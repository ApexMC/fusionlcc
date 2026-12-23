"use server"

import { revalidatePath } from "next/cache"
import { after } from "next/server"
import type Stripe from "stripe"

import {
  getAccountSession,
  getParentForUser,
  requireAdminSession, familyPermissionMessages, hasFamilyPermission } from "@/lib/account/auth"
import { clearEndedCheerBilling, getCombinedSubscriptionStatus } from "@/lib/account/cheer-payments"
import { cancelEnrollmentBilling, describeCanceledBilling, type EnrollmentBilling } from "@/lib/account/enrollment-cancellation"
import { OPEN_ENROLLMENT_STATUSES } from "@/lib/account/parent-enrollments"
import { endClassPaymentWaiver } from "@/lib/account/payments"
import { expireOpenCheckouts, isClosedEnrollment } from "@/lib/account/subscription-state"
import { getParentEmailAddress, sendContactEmail } from "@/lib/contact/email"
import { cheerApprovalMessage, cheerTryoutMessage } from "@/lib/contact/messages"
import { BLOCKED_ENROLLMENT_MESSAGE } from "@/lib/enrollments"
import { getStripe, getSubscriptionPeriod } from "@/lib/stripe/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getAccountUrl } from "@/lib/site_url"
import { logAdminResult } from "@/lib/account/activity-log"
import { recordContractSignature, type SignContractResult } from "@/lib/cheer/contracts"

type ActionResult = {
  ok: boolean
  message: string
  warning?: string
}

const adminStatuses = [
  "pending",
  "approved",
  "active",
  "denied",
  "canceled",
] as const

type AdminEnrollmentStatus = (typeof adminStatuses)[number]

type CheerEnrollmentDecisionContext = {
  previousStatus: string
  athleteName: string
  parentName: string
  parentEmail: string | null
  teamName: string
  billing: EnrollmentBilling
}

type ReassignmentCheerTeamRecord = {
  team_id: string | number
  tuition_price_id?: string | null
  fee_price_id?: string | null
}

type ReassignmentCheerEnrollmentRecord = {
  enrollment_id: string | number
  athlete_id?: string | number | null
  team_id?: string | number | null
  tuition_subscription_id?: string | null
  fee_subscription_id?: string | null
}

const versionIdPattern = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function isAdminEnrollmentStatus(
  value: string
): value is AdminEnrollmentStatus {
  return adminStatuses.includes(value as AdminEnrollmentStatus)
}

function getDisplayName(
  firstName?: string | null,
  lastName?: string | null,
  fallback = "Unknown"
) {
  return [firstName, lastName].filter(Boolean).join(" ").trim() || fallback
}

function normalizeSignature(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase()
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown email error."
}

function getStripeCustomerId(
  value: string | { id: string } | null | undefined
) {
  if (!value) {
    return null
  }

  return typeof value === "string" ? value : value.id
}

function getCheerReassignmentPriceIds(team: ReassignmentCheerTeamRecord) {
  const tuitionPriceId = team.tuition_price_id?.trim()
  const feePriceId = team.fee_price_id?.trim()

  if (!tuitionPriceId || !feePriceId) {
    throw new Error(
      "The new cheer team needs both tuition and cheer fee Stripe price IDs before a subscribed enrollment can be reassigned."
    )
  }

  if (tuitionPriceId === feePriceId) {
    throw new Error(
      "The new cheer team's tuition and cheer fee must use different Stripe price IDs."
    )
  }

  return { tuitionPriceId, feePriceId }
}

function getCheerReassignmentMetadata({
  subscription,
  enrollment,
  team,
  tuitionPriceId,
  feePriceId,
  role,
}: {
  subscription: Stripe.Subscription
  enrollment: ReassignmentCheerEnrollmentRecord
  team: ReassignmentCheerTeamRecord
  tuitionPriceId: string
  feePriceId: string
  role: "tuition" | "fee"
}) {
  const metadata: Record<string, string> = {
    ...subscription.metadata,
    enrollment_kind: "cheer",
    cheer_enrollment_id: String(enrollment.enrollment_id),
    team_id: String(team.team_id),
    schedule_id: "",
    subscription_role: role,
    tuition_price_id: tuitionPriceId,
    fee_price_id: feePriceId,
  }

  if (enrollment.athlete_id !== null && enrollment.athlete_id !== undefined) {
    metadata.athlete_id = String(enrollment.athlete_id)
  }

  return metadata
}

async function updateCheerSubscriptionPrice({
  stripe,
  subscription,
  priceId,
  metadata,
}: {
  stripe: Stripe
  subscription: Stripe.Subscription
  priceId: string
  metadata: Record<string, string>
}) {
  const subscriptionItems = subscription.items.data

  if (subscriptionItems.length !== 1) {
    throw new Error(
      "A cheer Stripe subscription has more than one item. Reassign it in Stripe manually, then update the enrollment."
    )
  }

  const subscriptionItem = subscriptionItems[0]

  if (subscriptionItem.price.id === priceId) {
    return stripe.subscriptions.update(subscription.id, { metadata })
  }

  return stripe.subscriptions.update(subscription.id, {
    items: [
      {
        id: subscriptionItem.id,
        price: priceId,
        quantity: subscriptionItem.quantity ?? 1,
      },
    ],
    metadata,
    payment_behavior: "allow_incomplete",
    proration_behavior: "create_prorations",
  })
}

async function updateStripeSubscriptionsForCheerReassignment({
  enrollment,
  team,
}: {
  enrollment: ReassignmentCheerEnrollmentRecord
  team: ReassignmentCheerTeamRecord
}) {
  const tuitionSubscriptionId = enrollment.tuition_subscription_id?.trim()
  const feeSubscriptionId = enrollment.fee_subscription_id?.trim()

  if (!tuitionSubscriptionId && !feeSubscriptionId) {
    return null
  }

  if (!tuitionSubscriptionId || !feeSubscriptionId) {
    throw new Error(
      "This cheer enrollment does not have both Stripe subscriptions attached. Repair its billing records before reassigning it."
    )
  }

  if (tuitionSubscriptionId === feeSubscriptionId) {
    throw new Error(
      "This cheer enrollment has the same Stripe subscription recorded for tuition and fees. Repair its billing records before reassigning it."
    )
  }

  const { tuitionPriceId, feePriceId } = getCheerReassignmentPriceIds(team)
  const stripe = getStripe()
  const [tuitionSubscription, feeSubscription] = await Promise.all([
    stripe.subscriptions.retrieve(tuitionSubscriptionId),
    stripe.subscriptions.retrieve(feeSubscriptionId),
  ])

  const [updatedTuitionSubscription, updatedFeeSubscription] =
    await Promise.all([
      updateCheerSubscriptionPrice({
        stripe,
        subscription: tuitionSubscription,
        priceId: tuitionPriceId,
        metadata: getCheerReassignmentMetadata({
          subscription: tuitionSubscription,
          enrollment,
          team,
          tuitionPriceId,
          feePriceId,
          role: "tuition",
        }),
      }),
      updateCheerSubscriptionPrice({
        stripe,
        subscription: feeSubscription,
        priceId: feePriceId,
        metadata: getCheerReassignmentMetadata({
          subscription: feeSubscription,
          enrollment,
          team,
          tuitionPriceId,
          feePriceId,
          role: "fee",
        }),
      }),
    ])

  return {
    tuitionSubscription: updatedTuitionSubscription,
    feeSubscription: updatedFeeSubscription,
  }
}

async function getCheerEnrollmentDecisionContext(
  enrollmentId: string
): Promise<
  | { ok: true; context: CheerEnrollmentDecisionContext }
  | { ok: false; message: string }
> {
  const supabase = createAdminClient()
  const { data: enrollment, error: enrollmentError } = await supabase
    .from("CheerEnrollments")
    .select("enrollment_id,athlete_id,parent_id,team_id,status,stripe_customer_id,tuition_subscription_id,fee_subscription_id")
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (enrollmentError || !enrollment) {
    return {
      ok: false,
      message: enrollmentError?.message ?? "Cheer enrollment was not found.",
    }
  }

  const athleteId =
    enrollment.athlete_id === null || enrollment.athlete_id === undefined
      ? null
      : String(enrollment.athlete_id)
  const teamId =
    enrollment.team_id === null || enrollment.team_id === undefined
      ? null
      : String(enrollment.team_id)
  const [athleteResult, teamResult] = await Promise.all([
    athleteId
      ? supabase
          .from("Athletes")
          .select("first_name,last_name,parent_id,user_id")
          .eq("athlete_id", athleteId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    teamId
      ? supabase
          .from("CheerTeams")
          .select("team_name")
          .eq("team_id", teamId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])

  if (athleteResult.error || teamResult.error) {
    return {
      ok: false,
      message:
        athleteResult.error?.message ??
        teamResult.error?.message ??
        "Cheer enrollment details could not be loaded.",
    }
  }

  const parentIdValue = enrollment.parent_id ?? athleteResult.data?.parent_id
  const parentId =
    parentIdValue === null || parentIdValue === undefined
      ? null
      : String(parentIdValue)
  const parentResult = parentId
    ? await supabase
        .from("Parents")
        .select("first_name,last_name,email,user_id")
        .eq("parent_id", parentId)
        .maybeSingle()
    : { data: null, error: null }

  if (parentResult.error) {
    return {
      ok: false,
      message: parentResult.error.message,
    }
  }

  const athlete = athleteResult.data
  const parent = parentResult.data
  const parentOwnsAthlete = Boolean(athlete && parent && (
    String(athlete.parent_id ?? "") === parentId ||
    (athlete.user_id && athlete.user_id === parent.user_id)
  ))

  return {
    ok: true,
    context: {
      previousStatus: enrollment.status?.trim().toLowerCase() || "unknown",
      athleteName: getDisplayName(
        athlete?.first_name,
        athlete?.last_name,
        athleteId ? `Athlete #${athleteId}` : "Your athlete"
      ),
      parentName: getDisplayName(
        parent?.first_name,
        parent?.last_name,
        "there"
      ),
      parentEmail: parentOwnsAthlete ? getParentEmailAddress(parent?.email) : null,
      teamName:
        teamResult.data?.team_name?.trim() ||
        (teamId ? `Team #${teamId}` : "their cheer team"),
      billing: {
        customerId: enrollment.stripe_customer_id ?? null,
        subscriptionIds: [enrollment.tuition_subscription_id, enrollment.fee_subscription_id]
          .filter((id): id is string => Boolean(id)),
      },
    },
  }
}

async function sendCheerApprovalEmail(
  context: CheerEnrollmentDecisionContext
): Promise<ActionResult> {
  if (!context.parentEmail) {
    return {
      ok: false,
      message: "No email address could be verified for this athlete’s parent.",
    }
  }

  try {
    await sendContactEmail({
      email: process.env.CONTACT_FROM_EMAIL,
      to: context.parentEmail,
      message: cheerApprovalMessage({ ...context, accountUrl: getAccountUrl() }),
    })
  } catch (error) {
    return {
      ok: false,
      message: `Parent email failed to send: ${getErrorMessage(error)}`,
    }
  }

  return {
    ok: true,
    message: `Parent email sent to ${context.parentEmail}.`,
  }
}

function revalidateEnrollmentPages() {
  revalidatePath("/account", "layout")
  revalidatePath("/account/admin/enrollments")
  revalidatePath("/account/admin/contract")
  revalidatePath("/competitive-cheer/request-tryout")
}

async function createCheerEnrollment({
  athleteId,
  teamId,
  status,
  expectedUserId,
}: {
  athleteId: string
  teamId: string
  status: AdminEnrollmentStatus
  expectedUserId?: string
}): Promise<ActionResult & { enrollmentId?: string }> {
  const normalizedAthleteId = athleteId.trim()
  const normalizedTeamId = teamId.trim()

  if (!normalizedAthleteId || !normalizedTeamId) {
    return {
      ok: false,
      message: "Choose an athlete and cheer team before submitting.",
    }
  }

  const supabase = createAdminClient()
  const [{ data: athlete, error: athleteError }, { data: team, error: teamError }] =
    await Promise.all([
      supabase
        .from("Athletes")
        .select("athlete_id,user_id,parent_id")
        .eq("athlete_id", normalizedAthleteId)
        .maybeSingle(),
      supabase
        .from("CheerTeams")
        .select("team_id")
        .eq("team_id", normalizedTeamId)
        .maybeSingle(),
    ])

  if (athleteError || !athlete) {
    return {
      ok: false,
      message: athleteError?.message ?? "Athlete was not found.",
    }
  }

  if (expectedUserId && athlete.user_id !== expectedUserId) {
    return {
      ok: false,
      message: "You can only request tryouts for athletes on your account.",
    }
  }

  if (teamError || !team) {
    return {
      ok: false,
      message: teamError?.message ?? "Cheer team was not found.",
    }
  }

  const { data: existingEnrollment, error: existingError } = await supabase
    .from("CheerEnrollments")
    .select("enrollment_id,status")
    .eq("athlete_id", normalizedAthleteId)
    .eq("team_id", normalizedTeamId)
    .in("status", OPEN_ENROLLMENT_STATUSES)
    .limit(1)
    .maybeSingle()

  if (existingError) {
    return {
      ok: false,
      message: existingError.message,
    }
  }

  if (existingEnrollment) {
    return {
      ok: false,
      message: BLOCKED_ENROLLMENT_MESSAGE,
    }
  }

  const { data, error } = await supabase
    .from("CheerEnrollments")
    .insert({
      athlete_id: normalizedAthleteId,
      parent_id: athlete.parent_id ?? null,
      team_id: normalizedTeamId,
      status,
    })
    .select("enrollment_id")
    .single()

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  revalidateEnrollmentPages()

  return {
    ok: true,
    message:
      status === "pending"
        ? "Your tryout request was submitted."
        : "Cheer enrollment created.",
    enrollmentId: String(data.enrollment_id),
  }
}

export async function requestCheerTryout({
  athleteId,
  teamId,
}: {
  athleteId: string
  teamId: string
}): Promise<ActionResult & { enrollmentId?: string }> {
  const session = await getAccountSession()

  if (!session?.userId) {
    return {
      ok: false,
      message: "You must be signed in to request a tryout.",
    }
  }

  if (!hasFamilyPermission(session, "manage")) {
    return { ok: false, message: familyPermissionMessages.manage }
  }

  const familyUserId = session.primaryUserId ?? session.userId
  const result = await createCheerEnrollment({
    athleteId,
    teamId,
    status: "pending",
    expectedUserId: familyUserId,
  })

  if (result.ok) {
    // Email staff after responding so the family is not kept waiting on the
    // mail server. Failures are only logged either way.
    const notification = {
      athleteId: athleteId.trim(),
      teamId: teamId.trim(),
      familyUserId,
    }
    after(() => sendCheerTryoutNotification(notification))
  }

  return result
}

// Tell staff about a new tryout request. A failed email must not undo or
// hide a saved request, so errors are only logged.
async function sendCheerTryoutNotification({
  athleteId,
  teamId,
  familyUserId,
}: {
  athleteId: string
  teamId: string
  familyUserId: string
}) {
  try {
    const supabase = createAdminClient()
    const [{ data: athlete }, { data: team }, parent] = await Promise.all([
      supabase
        .from("Athletes")
        .select("first_name,last_name")
        .eq("athlete_id", athleteId)
        .maybeSingle(),
      supabase
        .from("CheerTeams")
        .select("team_name")
        .eq("team_id", teamId)
        .maybeSingle(),
      getParentForUser(familyUserId),
    ])
    const athleteName = getDisplayName(
      athlete?.first_name,
      athlete?.last_name,
      "Unknown athlete"
    )

    await sendContactEmail({
      email: parent?.email,
      message: cheerTryoutMessage(athleteName, team?.team_name ?? `Cheer team #${teamId}`, parent),
    })
  } catch (error) {
    console.error("Cheer tryout notification failed", error)
  }
}

export async function signCheerContract({
  enrollmentId,
  signature,
  versionId,
}: {
  enrollmentId: string
  signature: string
  /** The contract version shown to the family; null for the built-in text. */
  versionId: string | null
}): Promise<ActionResult & { outdated?: boolean }> {
  const session = await getAccountSession()

  if (!session?.userId) {
    return {
      ok: false,
      message: "You must be signed in to sign the cheer contract.",
    }
  }

  if (!hasFamilyPermission(session, "manage")) {
    return { ok: false, message: familyPermissionMessages.manage }
  }

  if (versionId !== null && !versionIdPattern.test(versionId)) {
    return { ok: false, message: "Refresh the page to load the cheer contract, then sign it." }
  }

  const normalizedEnrollmentId = enrollmentId.trim()
  const normalizedSignature = signature.trim().replace(/\s+/g, " ")

  if (!normalizedEnrollmentId || !normalizedSignature) {
    return {
      ok: false,
      message: "Type your full name to sign the cheer contract.",
    }
  }

  if (normalizedSignature.length > 200) {
    return {
      ok: false,
      message: "The typed signature is too long.",
    }
  }

  const parent = await getParentForUser(session.primaryUserId ?? session.userId)

  if (!parent) {
    return {
      ok: false,
      message: "A parent account is required to sign the cheer contract.",
    }
  }

  const signer = session.primaryUserId && session.primaryUserId !== session.userId
    ? await getParentForUser(session.userId)
    : parent
  const expectedSignature = getDisplayName(
    signer?.first_name,
    signer?.last_name,
    ""
  )

  if (!expectedSignature) {
    return {
      ok: false,
      message:
        "Add your first and last name to your parent account before signing.",
    }
  }

  if (normalizeSignature(normalizedSignature) !== normalizeSignature(expectedSignature)) {
    return {
      ok: false,
      message: `Type ${expectedSignature} exactly as shown to sign the contract.`,
    }
  }

  const supabase = createAdminClient()
  const { data: enrollment, error: enrollmentError } = await supabase
    .from("CheerEnrollments")
    .select("enrollment_id,athlete_id,parent_id,status,contract_signed")
    .eq("enrollment_id", normalizedEnrollmentId)
    .maybeSingle()

  if (enrollmentError || !enrollment) {
    return {
      ok: false,
      message: enrollmentError?.message ?? "Cheer enrollment was not found.",
    }
  }

  const parentId = String(parent.parent_id)
  const enrollmentParentId =
    enrollment.parent_id === null || enrollment.parent_id === undefined
      ? null
      : String(enrollment.parent_id)
  let athleteBelongsToParent = false

  if (enrollment.athlete_id !== null && enrollment.athlete_id !== undefined) {
    const { data: athlete, error: athleteError } = await supabase
      .from("Athletes")
      .select("user_id,parent_id")
      .eq("athlete_id", enrollment.athlete_id)
      .maybeSingle()

    if (athleteError) {
      return {
        ok: false,
        message: athleteError.message,
      }
    }

    athleteBelongsToParent = Boolean(
      athlete &&
        (athlete.user_id === (session.primaryUserId ?? session.userId) ||
          String(athlete.parent_id ?? "") === parentId)
    )
  }

  if (
    !athleteBelongsToParent ||
    (enrollmentParentId !== null && enrollmentParentId !== parentId)
  ) {
    return {
      ok: false,
      message: "This cheer enrollment does not belong to your account.",
    }
  }

  const status = enrollment.status?.trim().toLowerCase()

  if (status !== "approved" && status !== "active") {
    return {
      ok: false,
      message: "The cheer contract can be signed after enrollment approval.",
    }
  }

  if (enrollment.contract_signed === true) {
    return {
      ok: true,
      message: "The cheer contract is already signed.",
    }
  }

  let result: SignContractResult

  try {
    result = await recordContractSignature({
      enrollmentId: normalizedEnrollmentId,
      versionId,
      signerUserId: session.userId,
      signerName: normalizedSignature,
    })
  } catch (error) {
    console.error("Cheer contract signature could not be saved", error)
    return { ok: false, message: "Your signature could not be saved. Please try again." }
  }

  if (result === "outdated") {
    return {
      ok: false,
      outdated: true,
      message: "The contract was just updated. Review the new version, then sign it.",
    }
  }

  if (result === "unavailable") {
    return {
      ok: false,
      message: "The cheer contract can be signed after enrollment approval.",
    }
  }

  revalidateEnrollmentPages()

  return {
    ok: true,
    message: status === "approved"
      ? "Cheer contract signed. You can now continue to payment."
      : "Cheer contract signed. Thank you!",
  }
}

async function createAdminCheerEnrollmentAction({
  athleteId,
  teamId,
  status,
}: {
  athleteId: string
  teamId: string
  status: string
}): Promise<ActionResult & { enrollmentId?: string }> {
  requireAdminSession(await getAccountSession())

  const normalizedStatus = status.trim().toLowerCase()

  if (!isAdminEnrollmentStatus(normalizedStatus)) {
    return {
      ok: false,
      message: "That cheer enrollment status is not supported.",
    }
  }

  return createCheerEnrollment({
    athleteId,
    teamId,
    status: normalizedStatus,
  })
}

async function reassignCheerEnrollmentAction({
  enrollmentId,
  teamId,
  confirmed,
}: {
  enrollmentId: string
  teamId: string
  confirmed: boolean
}): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const normalizedEnrollmentId = enrollmentId.trim()
  const normalizedTeamId = teamId.trim()

  if (!confirmed) {
    return {
      ok: false,
      message: "Confirm the Stripe subscription impact before reassigning.",
    }
  }

  if (!normalizedEnrollmentId || !normalizedTeamId) {
    return {
      ok: false,
      message: "Choose a cheer enrollment and team.",
    }
  }

  const supabase = createAdminClient()
  const { data: enrollmentData, error: enrollmentError } = await supabase
    .from("CheerEnrollments")
    .select(
      "enrollment_id,athlete_id,team_id,tuition_subscription_id,fee_subscription_id"
    )
    .eq("enrollment_id", normalizedEnrollmentId)
    .maybeSingle()

  if (enrollmentError || !enrollmentData) {
    return {
      ok: false,
      message: enrollmentError?.message ?? "Cheer enrollment was not found.",
    }
  }

  const enrollment = enrollmentData as ReassignmentCheerEnrollmentRecord
  if (String(enrollment.team_id ?? "") === normalizedTeamId) {
    return {
      ok: false,
      message: "Choose a different cheer team before reassigning.",
    }
  }

  const { data: teamData, error: teamError } = await supabase
    .from("CheerTeams")
    .select("team_id,tuition_price_id,fee_price_id")
    .eq("team_id", normalizedTeamId)
    .maybeSingle()

  if (teamError || !teamData) {
    return {
      ok: false,
      message: teamError?.message ?? "Cheer team was not found.",
    }
  }

  const team = teamData as ReassignmentCheerTeamRecord

  if (enrollment.athlete_id !== null && enrollment.athlete_id !== undefined) {
    const { data: existingEnrollment, error: existingError } = await supabase
      .from("CheerEnrollments")
      .select("enrollment_id,status")
      .eq("athlete_id", String(enrollment.athlete_id))
      .eq("team_id", normalizedTeamId)
      .neq("enrollment_id", normalizedEnrollmentId)
      .in("status", OPEN_ENROLLMENT_STATUSES)
      .limit(1)
      .maybeSingle()

    if (existingError) {
      return {
        ok: false,
        message: existingError.message,
      }
    }

    if (existingEnrollment) {
      return {
        ok: false,
        message: `This athlete already has a ${existingEnrollment.status} enrollment for that cheer team.`,
      }
    }
  }

  let stripeUpdated = false
  let updatedSubscriptions: Awaited<
    ReturnType<typeof updateStripeSubscriptionsForCheerReassignment>
  > = null

  try {
    updatedSubscriptions =
      await updateStripeSubscriptionsForCheerReassignment({
        enrollment,
        team,
      })
    stripeUpdated = Boolean(updatedSubscriptions)
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Cheer Stripe subscriptions could not be updated.",
    }
  }

  const updatePayload: {
    team_id: string
    schedule_id: null
    selection_required: boolean
    stripe_customer_id?: string | null
    tuition_subscription_id?: string
    fee_subscription_id?: string
    subscription_status?: string
    current_period_start?: string | null
    current_period_end?: string | null
  } = {
    team_id: normalizedTeamId,
    schedule_id: null,
    selection_required: false,
  }

  if (updatedSubscriptions) {
    const { tuitionSubscription, feeSubscription } = updatedSubscriptions
    const period = getSubscriptionPeriod(tuitionSubscription)
    updatePayload.stripe_customer_id =
      getStripeCustomerId(tuitionSubscription.customer) ??
      getStripeCustomerId(feeSubscription.customer)
    updatePayload.tuition_subscription_id = tuitionSubscription.id
    updatePayload.fee_subscription_id = feeSubscription.id
    updatePayload.subscription_status = getCombinedSubscriptionStatus(
      tuitionSubscription,
      feeSubscription
    )
    updatePayload.current_period_start = period.currentPeriodStart
    updatePayload.current_period_end = period.currentPeriodEnd
  }

  const { error: updateError } = await supabase
    .from("CheerEnrollments")
    .update(updatePayload)
    .eq("enrollment_id", normalizedEnrollmentId)

  if (updateError) {
    return {
      ok: false,
      message: stripeUpdated
        ? `Stripe was updated, but the cheer enrollment could not be saved locally: ${updateError.message}`
        : updateError.message,
    }
  }

  revalidateEnrollmentPages()

  return {
    ok: true,
    message: stripeUpdated
      ? "Cheer enrollment reassigned and tuition and cheer fee Stripe subscriptions updated."
      : "Cheer enrollment reassigned.",
  }
}

async function updateCheerEnrollmentAdminStatusAction({
  enrollmentId,
  status,
}: {
  enrollmentId: string
  status: string
}): Promise<ActionResult & { canceledSubscriptionIds?: string[] }> {
  requireAdminSession(await getAccountSession())

  const normalizedEnrollmentId = enrollmentId.trim()
  const normalizedStatus = status.trim().toLowerCase()

  if (!normalizedEnrollmentId) {
    return {
      ok: false,
      message: "Choose a cheer enrollment before updating its status.",
    }
  }

  if (!isAdminEnrollmentStatus(normalizedStatus)) {
    return {
      ok: false,
      message: "That cheer enrollment status is not supported.",
    }
  }

  const contextResult = await getCheerEnrollmentDecisionContext(
    normalizedEnrollmentId
  )

  if (!contextResult.ok) {
    return contextResult
  }

  // Tuition and the fee both end before the status is saved, so a closed
  // enrollment never keeps charging. If Stripe fails, staff can try again.
  const { billing } = contextResult.context
  const closing = isClosedEnrollment(normalizedStatus)
  let canceledSubscriptionIds: string[] = []

  if (closing) {
    const result = await cancelEnrollmentBilling({
      kind: "cheer",
      enrollmentId: normalizedEnrollmentId,
      billing,
    })

    if (!result.ok) return result
    canceledSubscriptionIds = result.canceledIds
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("CheerEnrollments")
    .update({
      status: normalizedStatus,
      // Stripe's own update can take a moment to arrive.
      ...(closing && billing.subscriptionIds.length ? { subscription_status: "canceled" } : {}),
    })
    .eq("enrollment_id", normalizedEnrollmentId)
    .select("enrollment_id,athlete_id,stripe_customer_id")
    .maybeSingle()

  if (error) {
    return {
      ok: false,
      message: `${error.message}${describeCanceledBilling(canceledSubscriptionIds)}`,
    }
  }

  if (!data) {
    return {
      ok: false,
      message: "Cheer enrollment was not found.",
    }
  }

  // The status is already saved, so a Stripe or database problem here is
  // reported instead of hiding that.
  let classesToPay = 0
  let billingWarning: string | undefined
  try {
    if (normalizedStatus === "approved") {
      await clearEndedCheerBilling(normalizedEnrollmentId)
    } else if (normalizedStatus !== "active") {
      // Ends the class waiver first: it must not depend on Stripe answering.
      if (data.athlete_id !== null && data.athlete_id !== undefined) {
        classesToPay = await endClassPaymentWaiver(data.athlete_id)
      }
      if (closing) {
        await expireOpenCheckouts(data.stripe_customer_id, "cheer", normalizedEnrollmentId)
      }
    }
  } catch (billingError) {
    console.error("Cheer billing could not be updated after a status change", billingError)
    billingWarning = "The status was saved, but billing could not be fully updated. Review this family's billing."
  }

  revalidateEnrollmentPages()

  const baseMessage = `Cheer enrollment ${normalizedStatus}.${describeCanceledBilling(canceledSubscriptionIds)}${
    classesToPay
      ? ` ${classesToPay === 1 ? "1 class enrollment is" : `${classesToPay} class enrollments are`} no longer covered by cheer and now ${classesToPay === 1 ? "needs" : "need"} payment.`
      : ""
  }`

  if (
    contextResult.context.previousStatus === "pending" &&
    normalizedStatus === "approved"
  ) {
    const emailResult = await sendCheerApprovalEmail(contextResult.context)

    if (emailResult.ok) {
      return {
        ok: true,
        message: `${baseMessage} ${emailResult.message}`,
        warning: billingWarning,
      }
    }

    return {
      ok: true,
      message: baseMessage,
      warning: [billingWarning, emailResult.message].filter(Boolean).join(" "),
    }
  }

  return {
    ok: true,
    message: baseMessage,
    warning: billingWarning,
    canceledSubscriptionIds,
  }
}

export async function createAdminCheerEnrollment(...args: Parameters<typeof createAdminCheerEnrollmentAction>) {
  return logAdminResult(await createAdminCheerEnrollmentAction(...args), (result) => ({ action: "cheer_enrollment.created", entityType: "cheer_enrollment", entityId: result.enrollmentId, summary: `Added a ${args[0].status} cheer enrollment for athlete #${args[0].athleteId} on team #${args[0].teamId}` }))
}

export async function reassignCheerEnrollment(...args: Parameters<typeof reassignCheerEnrollmentAction>) {
  return logAdminResult(await reassignCheerEnrollmentAction(...args), () => ({ action: "cheer_enrollment.reassigned", entityType: "cheer_enrollment", entityId: args[0].enrollmentId, summary: `Moved cheer enrollment #${args[0].enrollmentId} to team #${args[0].teamId}` }))
}

export async function updateCheerEnrollmentAdminStatus(...args: Parameters<typeof updateCheerEnrollmentAdminStatusAction>) {
  return logAdminResult(await updateCheerEnrollmentAdminStatusAction(...args), ({ canceledSubscriptionIds }) => ({ action: `cheer_enrollment.${args[0].status}`, entityType: "cheer_enrollment", entityId: args[0].enrollmentId, summary: `Set cheer enrollment #${args[0].enrollmentId} to ${args[0].status}`, ...(canceledSubscriptionIds?.length ? { details: { canceledSubscriptionIds } } : {}) }))
}
