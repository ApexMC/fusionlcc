"use server"

import { revalidatePath } from "next/cache"
import { after } from "next/server"
import type Stripe from "stripe"

import { logActivity, logAdminResult } from "@/lib/account/activity-log"
import { getScheduleCapacity, setEnrollmentWaitlisted } from "@/lib/account/capacity"
import { cancelEnrollmentBilling, checkReturnToPending, describeCanceledBilling, hasRunningBilling } from "@/lib/account/enrollment-cancellation"
import { isDuplicateEnrollmentError, saveNewEnrollment } from "@/lib/account/new-enrollment"
import { clearEndedClassBilling, hasClassPaymentWaiver } from "@/lib/account/payments"
import { expireOpenCheckouts, isClosedEnrollment, isSubscriptionRunning } from "@/lib/account/subscription-state"
import { getAccountSession, getParentForUser, requireAdminSession, familyPermissionMessages, hasFamilyPermission } from "@/lib/account/auth"
import { getMovedClassDiscounts } from "@/lib/account/class-discounts"
import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import { OPEN_ENROLLMENT_STATUSES } from "@/lib/account/parent-enrollments"
import { getParentEmailAddress, sendContactEmail } from "@/lib/contact/email"
import { enrollmentDecisionMessage, enrollmentRequestMessage } from "@/lib/contact/messages"
import { BLOCKED_ENROLLMENT_MESSAGE } from "@/lib/enrollments"
import { formatLocalTime } from "@/lib/local_time"
import { formatDay } from "@/lib/scheduling"
import { getAccountUrl } from "@/lib/site_url"
import { createAdminClient } from "@/lib/supabase/admin"
import { getStripe, getSubscriptionPeriod } from "@/lib/stripe/server"

type ActionResult = {
  ok: boolean
  message: string
  warning?: string
}

const adminStatuses = ["pending", "approved", "active", "denied", "canceled"] as const
type AdminEnrollmentStatus = (typeof adminStatuses)[number]

type EnrollmentStatusActionResult = ActionResult & {
  status?: AdminEnrollmentStatus
}

type AvailableClassSchedule = {
  scheduleId: string
  classId: string | null
}

type ReassignmentClassRecord = {
  class_id: string | number
  class_name?: string | null
  stripe_price_id?: string | null
}

type ReassignmentEnrollmentRecord = {
  enrollment_id: string | number
  athlete_id?: string | number | null
  class_id?: string | number | null
  schedule_id?: string | number | null
  selection_required?: boolean | null
  status?: string | null
  stripe_customer_id?: string | null
  stripe_subscription_id?: string | null
}

type EnrollmentOwnerAthlete = {
  athlete_id?: string | number | null
  user_id?: string | null
  parent_id?: string | number | null
  Parents?:
    | {
        parent_id?: string | number | null
        user_id?: string | null
      }
    | {
        parent_id?: string | number | null
        user_id?: string | null
      }[]
    | null
}

type ParentScheduleSelectionEnrollmentRecord = {
  enrollment_id: string | number
  athlete_id?: string | number | null
  class_id?: string | number | null
  schedule_id?: string | number | null
  selection_required?: boolean | null
  status?: string | null
  Athletes?: EnrollmentOwnerAthlete | EnrollmentOwnerAthlete[] | null
}

type EnrollmentDecisionStatus = "approved" | "denied"

type EnrollmentDecisionParent = {
  first_name?: string | null
  last_name?: string | null
  email?: string | null
}

type EnrollmentDecisionAthlete = {
  first_name?: string | null
  last_name?: string | null
  Parents?: EnrollmentDecisionParent | EnrollmentDecisionParent[] | null
}

type EnrollmentDecisionClass = {
  class_id?: string | number | null
  class_name?: string | null
}

type EnrollmentDecisionSchedule = {
  schedule_id?: string | number | null
  class_id?: string | number | null
  day_of_week?: string | number | null
  start_time?: string | null
  end_time?: string | null
  Classes?: EnrollmentDecisionClass | EnrollmentDecisionClass[] | null
}

type EnrollmentDecisionRecord = {
  enrollment_id: string | number
  athlete_id?: string | number | null
  class_id?: string | number | null
  schedule_id?: string | number | null
  status?: string | null
  stripe_customer_id?: string | null
  stripe_subscription_id?: string | null
  Athletes?: EnrollmentDecisionAthlete | EnrollmentDecisionAthlete[] | null
  ClassSchedules?:
    | EnrollmentDecisionSchedule
    | EnrollmentDecisionSchedule[]
    | null
}

type EnrollmentDecisionContext = {
  enrollmentId: string
  athleteId: string | null
  stripeCustomerId: string | null
  stripeSubscriptionId: string | null
  previousStatus: string
  athleteName: string
  parentName: string
  parentEmail: string | null
  className: string
  scheduleLabel: string | null
}

const enrollmentDecisionStatuses = new Set<EnrollmentDecisionStatus>([
  "approved",
  "denied",
])

function isAdminEnrollmentStatus(value: string): value is AdminEnrollmentStatus {
  return adminStatuses.includes(value as AdminEnrollmentStatus)
}

function firstRelation<T>(value: T | T[] | null | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function toId(value: string | number | null | undefined) {
  return value === null || value === undefined ? null : String(value)
}

function getDisplayName(
  firstName?: string | null,
  lastName?: string | null,
  fallback = "Unknown"
) {
  return [firstName, lastName].filter(Boolean).join(" ").trim() || fallback
}

function formatEnrollmentScheduleLabel(
  schedule: EnrollmentDecisionSchedule | null
) {
  if (!schedule) {
    return null
  }

  return `${formatDay(schedule.day_of_week)} ${formatLocalTime(
    schedule.start_time
  )} - ${formatLocalTime(schedule.end_time)}`
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown email error."
}

function shouldSendEnrollmentDecisionEmail(
  previousStatus: string,
  nextStatus: AdminEnrollmentStatus
): nextStatus is EnrollmentDecisionStatus {
  return (
    previousStatus.trim().toLowerCase() === "pending" &&
    enrollmentDecisionStatuses.has(nextStatus as EnrollmentDecisionStatus)
  )
}

async function getAvailableClassSchedule(scheduleId: string): Promise<
  | (ActionResult & {
      ok: false
    })
  | ({
      ok: true
      message: string
    } & AvailableClassSchedule)
> {
  const supabase = createAdminClient()
  const { data: scheduleRecord, error: scheduleError } = await supabase
    .from("ClassSchedules")
    .select("schedule_id,class_id,is_active,season_id")
    .eq("schedule_id", scheduleId)
    .maybeSingle()

  if (scheduleError || !scheduleRecord) {
    return {
      ok: false as const,
      message: scheduleError?.message ?? "Class schedule was not found.",
    }
  }

  if (scheduleRecord.is_active === false) {
    return {
      ok: false as const,
      message: "Choose an active class schedule.",
    }
  }

  if (
    scheduleRecord.season_id === null ||
    scheduleRecord.season_id === undefined
  ) {
    return {
      ok: false as const,
      message: "Choose a schedule in the active season.",
    }
  }

  const { data: seasonRecord, error: seasonError } = await supabase
    .from("ScheduleSeasons")
    .select("is_active")
    .eq("season_id", String(scheduleRecord.season_id))
    .maybeSingle()

  if (seasonError || !seasonRecord) {
    return {
      ok: false as const,
      message: seasonError?.message ?? "Schedule season was not found.",
    }
  }

  if (seasonRecord.is_active !== true) {
    return {
      ok: false as const,
      message: "Choose a schedule in the active season.",
    }
  }

  return {
    ok: true as const,
    message: "",
    scheduleId: String(scheduleRecord.schedule_id),
    classId:
      scheduleRecord.class_id === null || scheduleRecord.class_id === undefined
        ? null
        : String(scheduleRecord.class_id),
  }
}

async function updateStripeSubscriptionForReassignment({
  enrollment,
  classRecord,
  scheduleId,
}: {
  enrollment: ReassignmentEnrollmentRecord
  classRecord: ReassignmentClassRecord
  scheduleId: string
}) {
  if (!enrollment.stripe_subscription_id) {
    return null
  }

  const stripePriceId = classRecord.stripe_price_id?.trim()

  if (!stripePriceId) {
    throw new Error(
      "The new class needs a Stripe price ID before a subscribed enrollment can be reassigned."
    )
  }

  const stripe = getStripe()
  const subscription = await stripe.subscriptions.retrieve(
    enrollment.stripe_subscription_id,
    { expand: ["discounts", "items.data.discounts"] }
  )

  // Stripe refuses price changes on an ended subscription, and there is nothing
  // left to bill.
  if (isEndedSubscription(subscription.status)) {
    return null
  }

  const subscriptionItems = subscription.items.data

  if (subscriptionItems.length !== 1) {
    throw new Error(
      "This Stripe subscription has more than one item. Reassign it in Stripe manually, then update the enrollment."
    )
  }

  const subscriptionItem = subscriptionItems[0]
  const metadata: Record<string, string> = {
    ...subscription.metadata,
    enrollment_id: String(enrollment.enrollment_id),
    class_id: String(classRecord.class_id),
    schedule_id: scheduleId,
  }

  if (enrollment.athlete_id !== null && enrollment.athlete_id !== undefined) {
    metadata.athlete_id = String(enrollment.athlete_id)
  }

  if (subscriptionItem.price.id === stripePriceId) {
    return stripe.subscriptions.update(subscription.id, {
      metadata,
    })
  }

  const target = { priceId: stripePriceId, classId: classRecord.class_id }
  const moved = await getMovedClassDiscounts({ discounts: subscription.discounts, ...target })
  const movedItem = await getMovedClassDiscounts({ discounts: subscriptionItem.discounts, ...target })

  return stripe.subscriptions.update(subscription.id, {
    items: [
      {
        id: subscriptionItem.id,
        price: stripePriceId,
        quantity: subscriptionItem.quantity ?? 1,
        ...(movedItem.discounts === undefined ? {} : { discounts: movedItem.discounts }),
      },
    ],
    ...(moved.discounts === undefined ? {} : { discounts: moved.discounts }),
    metadata: { ...metadata, ...movedItem.metadata, ...moved.metadata },
    payment_behavior: "allow_incomplete",
    proration_behavior: "create_prorations",
  })
}

async function getEnrollmentDecisionContext(
  enrollmentId: string
): Promise<
  | { ok: true; context: EnrollmentDecisionContext }
  | { ok: false; message: string }
> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("Enrollments")
    .select(
      `
        enrollment_id,
        athlete_id,
        class_id,
        schedule_id,
        status,
        stripe_customer_id,
        stripe_subscription_id,
        Athletes(
          first_name,
          last_name,
          Parents(first_name, last_name, email)
        ),
        ClassSchedules(
          schedule_id,
          class_id,
          day_of_week,
          start_time,
          end_time,
          Classes(class_id, class_name)
        )
      `
    )
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  if (!data) {
    return {
      ok: false,
      message: "Enrollment was not found.",
    }
  }

  const enrollment = data as EnrollmentDecisionRecord
  const athlete = firstRelation(enrollment.Athletes)
  const parent = firstRelation(athlete?.Parents)
  const classSchedule = firstRelation(enrollment.ClassSchedules)
  const classRecord = firstRelation(classSchedule?.Classes)
  const classId = toId(
    enrollment.class_id ?? classSchedule?.class_id ?? classRecord?.class_id
  )

  return {
    ok: true,
    context: {
      enrollmentId: String(enrollment.enrollment_id),
      athleteId: toId(enrollment.athlete_id),
      stripeCustomerId: enrollment.stripe_customer_id ?? null,
      stripeSubscriptionId: enrollment.stripe_subscription_id ?? null,
      previousStatus: enrollment.status?.trim().toLowerCase() || "unknown",
      athleteName: getDisplayName(
        athlete?.first_name,
        athlete?.last_name,
        "Unknown athlete"
      ),
      parentName: getDisplayName(
        parent?.first_name,
        parent?.last_name,
        "there"
      ),
      parentEmail: getParentEmailAddress(parent?.email),
      className:
        classRecord?.class_name?.trim() ||
        (classId ? `Class #${classId}` : "Selected class"),
      scheduleLabel: formatEnrollmentScheduleLabel(classSchedule ?? null),
    },
  }
}

async function sendEnrollmentDecisionEmail({
  context,
  status,
  hasCheerEnrollment,
}: {
  context: EnrollmentDecisionContext
  status: EnrollmentDecisionStatus
  hasCheerEnrollment: boolean
}) {
  if (!context.parentEmail) {
    return {
      ok: false,
      message: "No parent email address was found, so no email was sent.",
    }
  }

  try {
    await sendContactEmail({
      email: process.env.CONTACT_FROM_EMAIL,
      to: context.parentEmail,
      message: enrollmentDecisionMessage({
        ...context,
        approved: status === "approved",
        hasCheerEnrollment,
        accountUrl: getAccountUrl(),
      }),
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

async function updateEnrollmentStatus(
  enrollmentId: string,
  status: AdminEnrollmentStatus
): Promise<EnrollmentStatusActionResult> {
  const session = requireAdminSession(await getAccountSession())
  const normalizedEnrollmentId = enrollmentId.trim()

  if (!normalizedEnrollmentId) {
    return {
      ok: false,
      message: "Choose an enrollment before updating its status.",
    }
  }

  const contextResult = await getEnrollmentDecisionContext(normalizedEnrollmentId)

  if (!contextResult.ok) {
    return {
      ok: false,
      message: contextResult.message,
    }
  }

  const supabase = createAdminClient()
  const { athleteId, stripeCustomerId, stripeSubscriptionId } = contextResult.context
  let hasCheerEnrollment = false

  // Cheer covers class fees, so there is nothing to pay. A class that is still
  // billed keeps its subscription until the cheer enrollment is paid.
  if (athleteId && (status === "approved" || status === "active")) {
    try {
      hasCheerEnrollment =
        (await hasClassPaymentWaiver(athleteId)) &&
        !(await isSubscriptionRunning(stripeSubscriptionId))
    } catch (waiverError) {
      console.error("Cheer coverage could not be checked before a status change", waiverError)
      return {
        ok: false,
        message: "This athlete's cheer and class billing could not be checked, so nothing was changed. Please try again.",
      }
    }
  }

  const nextStatus = hasCheerEnrollment ? "active" : status
  const billingRef = {
    kind: "class" as const,
    enrollmentId: normalizedEnrollmentId,
    billing: {
      customerId: stripeCustomerId,
      subscriptionIds: stripeSubscriptionId ? [stripeSubscriptionId] : [],
    },
  }

  if (nextStatus === "pending") {
    const message = await checkReturnToPending(billingRef)
    if (message) return { ok: false, message }
  }

  // Billing ends before the status is saved, so a closed enrollment never keeps
  // charging. If Stripe fails, nothing changes and staff can try again.
  const closing = isClosedEnrollment(nextStatus)
  let canceledSubscriptionIds: string[] = []

  if (closing) {
    const billing = await cancelEnrollmentBilling(billingRef)

    if (!billing.ok) return billing
    canceledSubscriptionIds = billing.canceledIds
  }

  const { error } = await supabase
    .from("Enrollments")
    .update({
      status: nextStatus,
      // Forget an ended subscription too: the waiver only ends with the cheer
      // enrollment when no subscription is saved.
      ...(hasCheerEnrollment
        ? {
            payment_status: "payment_not_required",
            stripe_subscription_id: null,
            subscription_status: null,
            current_period_start: null,
            current_period_end: null,
          }
        : {}),
      // Stripe's own update can take a moment to arrive.
      ...(closing && stripeSubscriptionId ? { subscription_status: "canceled" } : {}),
    })
    .eq("enrollment_id", normalizedEnrollmentId)

  if (error) {
    return {
      ok: false,
      message: isDuplicateEnrollmentError(error)
        ? "This athlete already has another open enrollment for that class. Use that one, or cancel it first."
        : `${error.message}${describeCanceledBilling(canceledSubscriptionIds)}`,
    }
  }

  // Checkout repeats the first step before it charges anyone, so a Stripe
  // outage here does not undo or hide the saved status.
  let billingWarning: string | undefined
  try {
    if (nextStatus === "approved") {
      await clearEndedClassBilling(normalizedEnrollmentId)
    } else if (nextStatus !== "active") {
      // An old payment page must not start billing for it.
      await expireOpenCheckouts(stripeCustomerId, "class", normalizedEnrollmentId)
    }
  } catch (billingError) {
    console.error("Class billing could not be updated after a status change", billingError)
    billingWarning = "The status was saved, but Stripe could not be checked. Review this family's billing."
  }

  // Any decision takes the request off the waitlist.
  if (contextResult.context.previousStatus === "pending" && nextStatus !== "pending") {
    await setEnrollmentWaitlisted(normalizedEnrollmentId, false)
  }

  await logActivity({
    actorUserId: session.userId,
    action: `enrollment.${nextStatus}`,
    entityType: "enrollment",
    entityId: normalizedEnrollmentId,
    summary: `Marked ${contextResult.context.athleteName}'s ${contextResult.context.className} enrollment ${nextStatus} (was ${contextResult.context.previousStatus})`,
    details: {
      previousStatus: contextResult.context.previousStatus,
      status: nextStatus,
      ...(canceledSubscriptionIds.length ? { canceledSubscriptionIds } : {}),
    },
  })

  const actor = session.roles.includes("owner") ? "owner" : "admin"
  const baseMessage = `Enrollment ${nextStatus} by ${actor}.${describeCanceledBilling(canceledSubscriptionIds)}`
  let emailMessage: string | null = null
  let warning = billingWarning

  if (
    shouldSendEnrollmentDecisionEmail(
      contextResult.context.previousStatus,
      status
    )
  ) {
    const emailResult = await sendEnrollmentDecisionEmail({
      context: contextResult.context,
      status,
      hasCheerEnrollment,
    })

    if (emailResult.ok) {
      emailMessage = emailResult.message
    } else {
      warning = [billingWarning, emailResult.message].filter(Boolean).join(" ")
    }
  }

  revalidatePath("/account")

  return {
    ok: true,
    message: emailMessage ? `${baseMessage} ${emailMessage}` : baseMessage,
    warning,
    status: nextStatus,
  }
}

// Tell staff about a new request. A failed email must not undo or hide a
// saved enrollment, so errors are only logged.
async function sendEnrollmentRequestNotification(
  enrollmentId: string,
  familyUserId: string,
  waitlisted = false
) {
  try {
    const [contextResult, parent] = await Promise.all([
      getEnrollmentDecisionContext(enrollmentId),
      getParentForUser(familyUserId),
    ])

    if (!contextResult.ok) {
      throw new Error(contextResult.message)
    }

    const { context } = contextResult
    await sendContactEmail({
      email: parent?.email,
      message: enrollmentRequestMessage(context, parent, waitlisted),
    })
  } catch (error) {
    console.error("Enrollment request notification failed", error)
  }
}

export async function updateEnrollmentAdminStatus({
  enrollmentId,
  status,
}: {
  enrollmentId: string
  status: string
}) {
  if (!isAdminEnrollmentStatus(status)) {
    return {
      ok: false,
      message: "That enrollment status is not supported.",
    }
  }

  return updateEnrollmentStatus(enrollmentId, status)
}

async function createAdminEnrollmentAction({
  athleteId,
  parentId,
  scheduleId,
  status,
}: {
  athleteId: string
  parentId?: string | null
  scheduleId: string
  status: string
}): Promise<ActionResult & { enrollmentId?: string }> {
  requireAdminSession(await getAccountSession())

  const normalizedAthleteId = athleteId.trim()
  const normalizedScheduleId = scheduleId.trim()
  const normalizedParentId = parentId?.trim() || null
  const normalizedStatus = status.trim().toLowerCase()

  if (!normalizedAthleteId || !normalizedScheduleId) {
    return {
      ok: false,
      message: "Choose an athlete and class schedule before creating an enrollment.",
    }
  }

  if (!isAdminEnrollmentStatus(normalizedStatus)) {
    return {
      ok: false,
      message: "That enrollment status is not supported.",
    }
  }

  const supabase = createAdminClient()
  const { data: athlete, error: athleteError } = await supabase
    .from("Athletes")
    .select("athlete_id,parent_id")
    .eq("athlete_id", normalizedAthleteId)
    .maybeSingle()

  if (athleteError || !athlete) {
    return {
      ok: false,
      message: athleteError?.message ?? "Athlete was not found.",
    }
  }

  const scheduleRecord = await getAvailableClassSchedule(normalizedScheduleId)

  if (!scheduleRecord.ok) {
    return {
      ok: false,
      message: scheduleRecord.message,
    }
  }

  if (!scheduleRecord.classId) {
    return {
      ok: false,
      message: "Choose a schedule assigned to a class.",
    }
  }

  const normalizedClassId = scheduleRecord.classId

  const resolvedParentId =
    normalizedParentId ??
    (athlete.parent_id === null || athlete.parent_id === undefined
      ? null
      : String(athlete.parent_id))

  if (!resolvedParentId) {
    return {
      ok: false,
      message: "The selected athlete does not have a linked parent account.",
    }
  }

  const { data: existingEnrollment, error: existingError } = await supabase
    .from("Enrollments")
    .select("enrollment_id,status")
    .eq("athlete_id", normalizedAthleteId)
    .eq("class_id", normalizedClassId)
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
      message: `This athlete already has a ${existingEnrollment.status} enrollment for that class. Re-assign it to change the schedule.`,
    }
  }

  // The same rule as approving a request: cheer covers class fees.
  let coveredByCheer = false
  if (normalizedStatus === "approved" || normalizedStatus === "active") {
    try {
      coveredByCheer = await hasClassPaymentWaiver(normalizedAthleteId)
    } catch (waiverError) {
      return { ok: false, message: getErrorMessage(waiverError) }
    }
  }

  const saved = await saveNewEnrollment({
    kind: "class",
    athleteId: normalizedAthleteId,
    programId: normalizedClassId,
    fields: {
      schedule_id: normalizedScheduleId,
      parent_id: resolvedParentId,
      status: coveredByCheer ? "active" : normalizedStatus,
      ...(coveredByCheer ? { payment_status: "payment_not_required" } : {}),
    },
  })

  if (!saved.ok) return saved

  revalidatePath("/account")

  return {
    ok: true,
    message: coveredByCheer
      ? "Enrollment created as active. Cheer covers this athlete's class fees, so there is nothing to pay."
      : "Enrollment created.",
    enrollmentId: saved.enrollmentId,
  }
}

async function reassignEnrollmentAction({
  enrollmentId,
  classId,
  scheduleId,
  confirmed,
}: {
  enrollmentId: string
  classId: string
  scheduleId: string
  confirmed: boolean
}): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const normalizedEnrollmentId = enrollmentId.trim()
  const normalizedClassId = classId.trim()
  const normalizedScheduleId = scheduleId.trim()

  if (!confirmed) {
    return {
      ok: false,
      message: "Confirm the Stripe subscription impact before reassigning.",
    }
  }

  if (!normalizedEnrollmentId || !normalizedClassId || !normalizedScheduleId) {
    return {
      ok: false,
      message: "Choose an enrollment, class, and class schedule.",
    }
  }

  const supabase = createAdminClient()
  const { data: enrollmentData, error: enrollmentError } = await supabase
    .from("Enrollments")
    .select(
      "enrollment_id,athlete_id,class_id,schedule_id,selection_required,status,stripe_customer_id,stripe_subscription_id"
    )
    .eq("enrollment_id", normalizedEnrollmentId)
    .maybeSingle()

  if (enrollmentError || !enrollmentData) {
    return {
      ok: false,
      message: enrollmentError?.message ?? "Enrollment was not found.",
    }
  }

  const enrollment = enrollmentData as ReassignmentEnrollmentRecord
  const scheduleRecord = await getAvailableClassSchedule(normalizedScheduleId)

  if (!scheduleRecord.ok) {
    return {
      ok: false,
      message: scheduleRecord.message,
    }
  }

  if (scheduleRecord.classId !== normalizedClassId) {
    return {
      ok: false,
      message: "Choose a schedule that belongs to the selected class.",
    }
  }

  if (String(enrollment.schedule_id ?? "") === normalizedScheduleId) {
    return {
      ok: false,
      message: "Choose a different schedule before reassigning.",
    }
  }

  const { data: classData, error: classError } = await supabase
    .from("Classes")
    .select("class_id,class_name,stripe_price_id")
    .eq("class_id", normalizedClassId)
    .maybeSingle()

  if (classError || !classData) {
    return {
      ok: false,
      message: classError?.message ?? "Class was not found.",
    }
  }

  const classRecord = classData as ReassignmentClassRecord

  if (enrollment.athlete_id !== null && enrollment.athlete_id !== undefined) {
    const { data: existingEnrollment, error: existingError } = await supabase
      .from("Enrollments")
      .select("enrollment_id,status")
      .eq("athlete_id", String(enrollment.athlete_id))
      .eq("class_id", normalizedClassId)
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
        message: `This athlete already has a ${existingEnrollment.status} enrollment for that class.`,
      }
    }
  }

  try {
    // A payment page opened earlier would bill the old class's price.
    await expireOpenCheckouts(enrollment.stripe_customer_id, "class", normalizedEnrollmentId)
  } catch (error) {
    console.error("Open checkouts could not be closed before a reassignment", error)
    return {
      ok: false,
      message: "The family's open payment page could not be closed, so nothing was changed. Refresh to check whether they just paid, then try again.",
    }
  }

  // Move the enrollment first. The database can refuse the move, and that must
  // happen before Stripe changes what the family pays.
  const { error: moveError } = await supabase
    .from("Enrollments")
    .update({
      class_id: normalizedClassId,
      schedule_id: normalizedScheduleId,
      selection_required: false,
    })
    .eq("enrollment_id", normalizedEnrollmentId)

  if (moveError) {
    return {
      ok: false,
      message: isDuplicateEnrollmentError(moveError)
        ? `This athlete was in ${classRecord.class_name ?? "that class"} before, and that closed enrollment is still on file, so this one cannot move there. Nothing was changed. Set the closed enrollment to Approved and cancel this one instead.`
        : moveError.message,
    }
  }

  let updatedSubscription: Stripe.Subscription | null = null

  try {
    updatedSubscription = await updateStripeSubscriptionForReassignment({
      enrollment,
      classRecord,
      scheduleId: normalizedScheduleId,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Stripe subscription could not be updated."
    const { error: undoError } = await supabase
      .from("Enrollments")
      .update({
        class_id: enrollment.class_id,
        schedule_id: enrollment.schedule_id ?? null,
        selection_required: enrollment.selection_required ?? false,
      })
      .eq("enrollment_id", normalizedEnrollmentId)

    if (undoError) {
      console.error("A reassignment could not be undone after Stripe failed", { enrollmentId: normalizedEnrollmentId, undoError })
      return {
        ok: false,
        message: `${message} The enrollment already moved to the new class and could not be moved back, so it still bills the old price. Re-assign it again.`,
      }
    }

    return { ok: false, message }
  }

  if (updatedSubscription) {
    const period = getSubscriptionPeriod(updatedSubscription)
    const { error: billingError } = await supabase
      .from("Enrollments")
      .update({
        subscription_status: updatedSubscription.status,
        current_period_start: period.currentPeriodStart,
        current_period_end: period.currentPeriodEnd,
      })
      .eq("enrollment_id", normalizedEnrollmentId)
      .eq("stripe_subscription_id", updatedSubscription.id)

    // Stripe also sends this change to the webhook, which saves it again.
    if (billingError) {
      console.error("Billing details could not be saved after a reassignment", { enrollmentId: normalizedEnrollmentId, billingError })
    }
  }

  revalidatePath("/account")

  return {
    ok: true,
    message: updatedSubscription
      ? "Enrollment reassigned and Stripe subscription updated."
      : "Enrollment reassigned.",
  }
}

export async function selectEnrollmentScheduleSlot({
  enrollmentId,
  scheduleId,
}: {
  enrollmentId: string
  scheduleId: string
}): Promise<ActionResult> {
  const session = await getAccountSession()

  if (!session?.userId) {
    return {
      ok: false,
      message: "You must be signed in to choose an enrollment schedule.",
    }
  }

  if (!hasFamilyPermission(session, "manage")) {
    return { ok: false, message: familyPermissionMessages.manage }
  }

  const normalizedEnrollmentId = enrollmentId.trim()
  const normalizedScheduleId = scheduleId.trim()

  if (!normalizedEnrollmentId || !normalizedScheduleId) {
    return {
      ok: false,
      message: "Choose an enrollment and class schedule.",
    }
  }

  const supabase = createAdminClient()
  const { data: enrollmentData, error: enrollmentError } = await supabase
    .from("Enrollments")
    .select(
      "enrollment_id,athlete_id,class_id,schedule_id,status,selection_required,Athletes(athlete_id,user_id,parent_id,Parents(parent_id,user_id))"
    )
    .eq("enrollment_id", normalizedEnrollmentId)
    .maybeSingle()

  if (enrollmentError || !enrollmentData) {
    return {
      ok: false,
      message: enrollmentError?.message ?? "Enrollment was not found.",
    }
  }

  const enrollment =
    enrollmentData as ParentScheduleSelectionEnrollmentRecord
  const athlete = firstRelation(enrollment.Athletes)
  const parent = firstRelation(athlete?.Parents)
  const ownsEnrollment =
    athlete?.user_id === (session.primaryUserId ?? session.userId) || parent?.user_id === (session.primaryUserId ?? session.userId)

  if (!ownsEnrollment) {
    return {
      ok: false,
      message: "You can only choose schedules for your own athletes.",
    }
  }

  if (enrollment.selection_required !== true) {
    return {
      ok: false,
      message: "This enrollment does not require a schedule selection.",
    }
  }

  const scheduleRecord = await getAvailableClassSchedule(normalizedScheduleId)

  if (!scheduleRecord.ok) {
    return {
      ok: false,
      message: scheduleRecord.message,
    }
  }

  if (!scheduleRecord.classId) {
    return {
      ok: false,
      message: "Choose a schedule that belongs to a class.",
    }
  }

  let enrollmentClassId =
    enrollment.class_id === null || enrollment.class_id === undefined
      ? null
      : String(enrollment.class_id)

  if (!enrollmentClassId && enrollment.schedule_id) {
    const { data: currentSchedule, error: currentScheduleError } =
      await supabase
        .from("ClassSchedules")
        .select("class_id")
        .eq("schedule_id", String(enrollment.schedule_id))
        .maybeSingle()

    if (currentScheduleError) {
      return {
        ok: false,
        message: currentScheduleError.message,
      }
    }

    enrollmentClassId =
      currentSchedule?.class_id === null ||
      currentSchedule?.class_id === undefined
        ? null
        : String(currentSchedule.class_id)
  }

  if (!enrollmentClassId) {
    return {
      ok: false,
      message: "This enrollment is missing class information.",
    }
  }

  if (scheduleRecord.classId !== enrollmentClassId) {
    return {
      ok: false,
      message: "Choose a schedule for the enrolled class.",
    }
  }

  if (enrollment.athlete_id !== null && enrollment.athlete_id !== undefined) {
    const { data: existingEnrollment, error: existingError } = await supabase
      .from("Enrollments")
      .select("enrollment_id,status")
      .eq("athlete_id", String(enrollment.athlete_id))
      .eq("schedule_id", normalizedScheduleId)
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
        message: `This athlete already has a ${existingEnrollment.status} enrollment for that class schedule.`,
      }
    }
  }

  const { error: updateError } = await supabase
    .from("Enrollments")
    .update({
      class_id: scheduleRecord.classId,
      schedule_id: normalizedScheduleId,
      selection_required: false,
    })
    .eq("enrollment_id", normalizedEnrollmentId)

  if (updateError) {
    return {
      ok: false,
      message: updateError.message,
    }
  }

  revalidatePath("/account", "layout")

  return {
    ok: true,
    message: "Enrollment schedule updated.",
  }
}

export async function requestEnrollment({
  athleteId,
  classId,
  scheduleId,
}: {
  athleteId: string
  classId: string | number
  scheduleId: string | number
}): Promise<ActionResult & { enrollmentId?: string }> {
  const session = await getAccountSession()

  if (!session?.userId) {
    return {
      ok: false,
      message: "You must be signed in to request an enrollment.",
    }
  }

  if (!hasFamilyPermission(session, "manage")) {
    return { ok: false, message: familyPermissionMessages.manage }
  }

  const supabase = createAdminClient()
  const normalizedScheduleId = String(scheduleId).trim()
  const normalizedClassId = String(classId).trim()

  if (!normalizedScheduleId) {
    return {
      ok: false,
      message: "Choose a class schedule before requesting enrollment.",
    }
  }

  const { data: athlete, error: athleteError } = await supabase
    .from("Athletes")
    .select("athlete_id,user_id,parent_id")
    .eq("athlete_id", athleteId)
    .maybeSingle()

  if (athleteError || !athlete) {
    return {
      ok: false,
      message: athleteError?.message ?? "Athlete was not found.",
    }
  }

  if (athlete.user_id !== (session.primaryUserId ?? session.userId)) {
    return {
      ok: false,
      message: "You can only request enrollments for your own athletes.",
    }
  }

  const scheduleRecord = await getAvailableClassSchedule(normalizedScheduleId)

  if (!scheduleRecord.ok) {
    return {
      ok: false,
      message: scheduleRecord.message,
    }
  }

  if (scheduleRecord.classId !== normalizedClassId) {
    return {
      ok: false,
      message: "Choose a schedule that belongs to the selected class.",
    }
  }

  const { data: existingEnrollment, error: existingError } = await supabase
    .from("Enrollments")
    .select("enrollment_id,status")
    .eq("athlete_id", athleteId)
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

  const saved = await saveNewEnrollment({
    kind: "class",
    athleteId,
    programId: normalizedClassId,
    fields: {
      parent_id: athlete.parent_id ?? null,
      schedule_id: normalizedScheduleId,
      status: "pending",
    },
  })

  if (!saved.ok) return saved

  // Send the staff email after responding so the family is not kept waiting
  // on the mail server. Failures are only logged either way.
  const { enrollmentId } = saved
  const familyUserId = session.primaryUserId ?? session.userId

  // A request for a full class still goes to staff, flagged as waitlisted.
  let waitlisted = false
  try {
    const capacity = await getScheduleCapacity(normalizedScheduleId)
    // Also clears a flag left on an enrollment that was closed and reopened.
    const flagged = await setEnrollmentWaitlisted(enrollmentId, capacity.full)
    waitlisted = capacity.full && flagged
  } catch (capacityError) {
    console.error("Class capacity could not be checked", capacityError)
  }

  after(() => sendEnrollmentRequestNotification(enrollmentId, familyUserId, waitlisted))
  revalidatePath("/account", "layout")

  return {
    ok: true,
    message: waitlisted
      ? "This class is full, so your request is on the waitlist. We'll approve it when a spot opens."
      : "Your enrollment request was submitted.",
    enrollmentId,
  }
}

export async function cancelEnrollmentRequest(
  enrollmentId: string
): Promise<ActionResult> {
  const session = await getAccountSession()

  if (!session?.userId) {
    return {
      ok: false,
      message: "You must be signed in to cancel an enrollment request.",
    }
  }

  if (!hasFamilyPermission(session, "manage")) {
    return { ok: false, message: familyPermissionMessages.manage }
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("Enrollments")
    .select(
      "enrollment_id,status,stripe_customer_id,stripe_subscription_id,Athletes(athlete_id,user_id,parent_id,Parents(parent_id,user_id))"
    )
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (error || !data) {
    return {
      ok: false,
      message: error?.message ?? "Enrollment was not found.",
    }
  }

  const athlete = Array.isArray(data.Athletes)
    ? data.Athletes[0]
    : data.Athletes
  const parent = Array.isArray(athlete?.Parents)
    ? athlete?.Parents[0]
    : athlete?.Parents
  const ownsEnrollment =
    athlete?.user_id === (session.primaryUserId ?? session.userId) || parent?.user_id === (session.primaryUserId ?? session.userId)

  if (!ownsEnrollment) {
    return {
      ok: false,
      message: "You can only cancel enrollment requests for your own athletes.",
    }
  }

  if (data.status !== "pending") {
    return {
      ok: false,
      message: "Only pending enrollment requests can be canceled here.",
    }
  }

  try {
    const stillBilled = await hasRunningBilling({
      kind: "class",
      enrollmentId: String(data.enrollment_id),
      billing: {
        customerId: data.stripe_customer_id ?? null,
        subscriptionIds: data.stripe_subscription_id ? [data.stripe_subscription_id] : [],
      },
    })

    if (stillBilled) {
      return {
        ok: false,
        message: "This class still has a subscription. Cancel it under Subscriptions & Payments, or contact our staff.",
      }
    }
  } catch (billingError) {
    console.error("Billing could not be checked before canceling a request", billingError)
    return { ok: false, message: "Billing for this class could not be checked. Please try again." }
  }

  const { count: attendanceCount, error: attendanceError } = await supabase
    .from("ClassSessionAttendance")
    .select("attendance_id", { count: "exact", head: true })
    .eq("enrollment_id", enrollmentId)

  if (attendanceError) {
    return {
      ok: false,
      message: attendanceError.message,
    }
  }

  // Deleting an enrollment also deletes its attendance, so one the athlete
  // attended or paid for before is closed instead.
  const hasHistory = Boolean(data.stripe_customer_id || attendanceCount)
  const enrollments = supabase.from("Enrollments")

  // Re-check the status in the change itself so a request an admin approves
  // or denies after the read above is never removed.
  const { data: removedRows, error: updateError } = await (hasHistory
    ? enrollments.update({ status: "canceled" })
    : enrollments.delete())
    .eq("enrollment_id", enrollmentId)
    .eq("status", "pending")
    .select("enrollment_id")

  if (updateError) {
    return {
      ok: false,
      message: updateError.message,
    }
  }

  if (!removedRows?.length) {
    revalidatePath("/account", "layout")

    return {
      ok: false,
      message: "This request has already been reviewed. Refresh to see its current status.",
    }
  }

  revalidatePath("/account", "layout")

  return {
    ok: true,
    message: "Enrollment request canceled.",
  }
}

async function updateClassBillingConfigAction({
  classId,
  className,
  classType,
  classDescription,
  programType,
  billingDay,
  stripePriceId,
}: {
  classId?: string | null
  className: string
  classType?: string | null
  classDescription?: string | null
  programType: string
  billingDay: number
  stripePriceId: string
}): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const normalizedProgramType = programType.trim()
  const normalizedPriceId = stripePriceId.trim()

  if (!["competitive_cheer", "gymnastics"].includes(normalizedProgramType)) {
    return {
      ok: false,
      message: "Choose competitive cheer or gymnastics.",
    }
  }

  if (billingDay !== 1 && billingDay !== 15) {
    return {
      ok: false,
      message: "Billing day must be 1 or 15.",
    }
  }

  if (normalizedPriceId && !normalizedPriceId.startsWith("price_")) {
    return {
      ok: false,
      message: "Stripe price IDs usually start with price_.",
    }
  }

  const supabase = createAdminClient()
  const payload = {
    class_name: className.trim() || "Untitled class",
    class_description: classDescription?.trim() || null,
    type: classType?.trim() || normalizedProgramType,
    program_type: normalizedProgramType,
    billing_day: billingDay,
    stripe_price_id: normalizedPriceId || null,
  }
  const mutation = classId
    ? supabase
        .from("Classes")
        .upsert({
          class_id: classId,
          ...payload,
        })
    : supabase.from("Classes").insert(payload)
  const { error } = await mutation

  if (error) {
    return {
      ok: false,
      message:
        "Class billing columns are missing or the class could not be saved. Apply the billing migration, then try again.",
    }
  }

  revalidatePath("/account")

  return {
    ok: true,
    message: "Class billing settings updated.",
  }
}

export async function createAdminEnrollment(...args: Parameters<typeof createAdminEnrollmentAction>) {
  return logAdminResult(await createAdminEnrollmentAction(...args), (result) => ({ action: "enrollment.created", entityType: "enrollment", entityId: result.enrollmentId, summary: `Added a ${args[0].status} class enrollment for athlete #${args[0].athleteId} (schedule #${args[0].scheduleId})` }))
}

export async function reassignEnrollment(...args: Parameters<typeof reassignEnrollmentAction>) {
  return logAdminResult(await reassignEnrollmentAction(...args), () => ({ action: "enrollment.reassigned", entityType: "enrollment", entityId: args[0].enrollmentId, summary: `Moved class enrollment #${args[0].enrollmentId} to schedule #${args[0].scheduleId}` }))
}

export async function updateClassBillingConfig(...args: Parameters<typeof updateClassBillingConfigAction>) {
  return logAdminResult(await updateClassBillingConfigAction(...args), () => ({ action: args[0].classId ? "billing.class_updated" : "billing.class_created", entityType: "billing", entityId: args[0].classId, summary: `Saved billing setup for class ${args[0].className}` }))
}
