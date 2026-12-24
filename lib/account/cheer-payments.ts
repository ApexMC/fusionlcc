import "server-only"

import Stripe from "stripe"

import { getAccountSession, getParentForUser } from "@/lib/account/auth"
import { isEndedSubscription, isOverdueSubscription } from "@/lib/account/customer-billing-types"
import { getScheduledEnd, saveScheduledEnd } from "@/lib/account/scheduled-end"
import {
  expireOpenCheckouts,
  isClosedEnrollment,
  isForEnrollment,
  isSubscriptionRunning,
} from "@/lib/account/subscription-state"
import type {
  AthleteRecord,
  CheerEnrollmentRecord,
  CheerTeamRecord,
  ParentRecord,
} from "@/lib/account/types"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  getNextBillingAnchorUnix,
  getSubscriptionPeriod,
  getStripe,
} from "@/lib/stripe/server"
import {
  cancelClassSubscriptionsForAthlete,
  endClassPaymentWaiver,
  normalizeEnrollmentPaymentStatus,
} from "@/lib/account/payments"

type CheerSubscriptionRole = "tuition" | "fee"

type ParentCheerEnrollmentPaymentContext = {
  userId: string
  enrollment: CheerEnrollmentRecord
  athlete: AthleteRecord
  parent: ParentRecord
  team: CheerTeamRecord
}

const activeSubscriptionStatuses = new Set<Stripe.Subscription.Status>([
  "active",
  "trialing",
])

function getStripeId(value: string | { id: string } | null | undefined) {
  if (!value) {
    return null
  }

  return typeof value === "string" ? value : value.id
}

/**
 * Canceling cheer ends tuition and the fee on their own billing days, up to
 * two weeks apart. Until the last one does, the family has done nothing wrong,
 * so the enrollment is not overdue. Null unless exactly one half has ended and
 * the other is paid and set to end too.
 */
function getEndingPairStatus(
  tuitionSubscription: Stripe.Subscription,
  feeSubscription: Stripe.Subscription
) {
  const running = [tuitionSubscription, feeSubscription].filter(
    (subscription) => !isEndedSubscription(subscription.status)
  )

  return running.length === 1 &&
    activeSubscriptionStatuses.has(running[0].status) &&
    getScheduledEnd(running[0])
    ? running[0].status
    : null
}

export function getCombinedSubscriptionStatus(
  tuitionSubscription: Stripe.Subscription,
  feeSubscription: Stripe.Subscription
) {
  const statuses = [tuitionSubscription.status, feeSubscription.status]

  if (statuses.every((status) => activeSubscriptionStatuses.has(status))) {
    return statuses.includes("trialing") ? "trialing" : "active"
  }

  const problemStatus = [
    "past_due",
    "unpaid",
    "incomplete",
    "paused",
  ].find((status) => statuses.includes(status as Stripe.Subscription.Status))

  if (problemStatus) {
    return problemStatus
  }

  const endingPairStatus = getEndingPairStatus(tuitionSubscription, feeSubscription)

  if (endingPairStatus) {
    return endingPairStatus
  }

  // With only one ended, the other still charges, so the pair has not ended.
  return statuses.every(isEndedSubscription) ? statuses[0] : "inactive"
}

function getEnrollmentLifecycleStatus(
  tuitionSubscription: Stripe.Subscription,
  feeSubscription: Stripe.Subscription,
  eventType?: Stripe.Event.Type
) {
  if (
    eventType === "checkout.session.completed" &&
    !isOverdueSubscription(tuitionSubscription.status) &&
    !isOverdueSubscription(feeSubscription.status)
  ) {
    return "active"
  }

  if (
    (activeSubscriptionStatuses.has(tuitionSubscription.status) &&
      activeSubscriptionStatuses.has(feeSubscription.status)) ||
    getEndingPairStatus(tuitionSubscription, feeSubscription)
  ) {
    return "active"
  }

  if (
    tuitionSubscription.status === "canceled" &&
    feeSubscription.status === "canceled"
  ) {
    return "canceled"
  }

  return "inactive"
}

function getCheerSubscriptionRole(
  subscription: Stripe.Subscription
): CheerSubscriptionRole | null {
  const role = subscription.metadata?.subscription_role
  return role === "tuition" || role === "fee" ? role : null
}

export async function getParentCheerEnrollmentPaymentContext(
  enrollmentId: string
): Promise<ParentCheerEnrollmentPaymentContext> {
  const session = await getAccountSession()

  if (!session?.userId) {
    throw new Error("You must be signed in.")
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("CheerEnrollments")
    .select(
      "enrollment_id,athlete_id,team_id,parent_id,status,contract_signed,stripe_customer_id,tuition_subscription_id,fee_subscription_id,subscription_status,current_period_start,current_period_end,payment_status"
    )
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (error) {
    throw new Error(
      "Cheer enrollment billing columns are missing. Apply the cheer billing migration before creating Stripe sessions."
    )
  }

  const enrollment = data as CheerEnrollmentRecord | null

  if (!enrollment) {
    throw new Error("Cheer enrollment was not found.")
  }

  if (!enrollment.athlete_id || !enrollment.team_id) {
    throw new Error("Cheer enrollment is missing its athlete or team record.")
  }

  const [{ data: athleteData, error: athleteError }, { data: teamData, error: teamError }, parent] =
    await Promise.all([
      supabase
        .from("Athletes")
        .select("athlete_id,user_id,parent_id,first_name,last_name")
        .eq("athlete_id", enrollment.athlete_id)
        .maybeSingle(),
      supabase
        .from("CheerTeams")
        .select(
          "team_id,team_name,type,program_type,tuition_price_id,fee_price_id"
        )
        .eq("team_id", enrollment.team_id)
        .maybeSingle(),
      getParentForUser(session.primaryUserId ?? session.userId),
    ])

  if (athleteError || !athleteData) {
    throw new Error(athleteError?.message ?? "Athlete was not found.")
  }

  if (teamError || !teamData) {
    throw new Error(teamError?.message ?? "Cheer team was not found.")
  }

  if (!parent) {
    throw new Error("Parent account was not found.")
  }

  const athlete = athleteData as AthleteRecord
  const team = teamData as CheerTeamRecord
  const parentId = String(parent.parent_id)
  const enrollmentParentId = enrollment.parent_id
    ? String(enrollment.parent_id)
    : null
  const athleteParentId = athlete.parent_id ? String(athlete.parent_id) : null
  const athleteBelongsToUser =
    athlete.user_id === (session.primaryUserId ?? session.userId) || athleteParentId === parentId

  if (
    !athleteBelongsToUser ||
    (enrollmentParentId !== null && enrollmentParentId !== parentId)
  ) {
    throw new Error("This cheer enrollment does not belong to your account.")
  }

  return {
    userId: session.userId,
    enrollment,
    athlete,
    parent,
    team,
  }
}

export function ensureApprovedCheerEnrollment(
  enrollment: CheerEnrollmentRecord
) {
  if (enrollment.status !== "approved") {
    throw new Error("Only approved cheer enrollments can start subscriptions.")
  }
}

export function ensureSignedCheerContract(enrollment: CheerEnrollmentRecord) {
  if (enrollment.contract_signed !== true) {
    throw new Error(
      "Review and sign the cheer contract on your account dashboard before starting payment."
    )
  }
}

/**
 * Forgets tuition and fee subscriptions once both have ended, so the family
 * can pay again. Returns false, changing nothing, while either still runs.
 */
export async function clearEndedCheerBilling(enrollmentId: string | number) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("CheerEnrollments")
    .select("tuition_subscription_id,fee_subscription_id")
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }

  const tuitionId = (data?.tuition_subscription_id ?? null) as string | null
  const feeId = (data?.fee_subscription_id ?? null) as string | null

  if (!tuitionId && !feeId) {
    return true
  }

  if ((await isSubscriptionRunning(tuitionId)) || (await isSubscriptionRunning(feeId))) {
    return false
  }

  let update = supabase
    .from("CheerEnrollments")
    .update({
      tuition_subscription_id: null,
      fee_subscription_id: null,
      subscription_status: null,
      current_period_start: null,
      current_period_end: null,
      payment_status: null,
    })
    .eq("enrollment_id", enrollmentId)

  update = tuitionId
    ? update.eq("tuition_subscription_id", tuitionId)
    : update.is("tuition_subscription_id", null)
  update = feeId
    ? update.eq("fee_subscription_id", feeId)
    : update.is("fee_subscription_id", null)

  const { error: updateError } = await update

  if (updateError) {
    throw new Error(updateError.message)
  }

  return true
}

/** Makes sure a new cheer Checkout cannot charge a family twice. */
export async function prepareCheerCheckout({
  enrollmentId,
  customerId,
}: {
  enrollmentId: string | number
  customerId: string
}) {
  if (!(await clearEndedCheerBilling(enrollmentId))) {
    throw new Error(
      "This cheer enrollment already has Stripe billing attached. Refresh the page or manage the existing subscriptions."
    )
  }

  await expireOpenCheckouts(customerId, "cheer", enrollmentId)
}

export function getCheerBillingConfig(team: CheerTeamRecord) {
  const tuitionPriceId = team.tuition_price_id?.trim()
  const feePriceId = team.fee_price_id?.trim()

  if (!tuitionPriceId || !feePriceId) {
    throw new Error(
      "This cheer team needs both tuition and cheer fee Stripe price IDs before payments can start."
    )
  }

  if (tuitionPriceId === feePriceId) {
    throw new Error(
      "The tuition and cheer fee must use different Stripe price IDs."
    )
  }

  return { tuitionPriceId, feePriceId }
}

export async function saveCheerStripeCustomerId({
  enrollmentId,
  parentId,
  stripeCustomerId,
}: {
  enrollmentId: string | number
  parentId: string | number
  stripeCustomerId: string
}) {
  const supabase = createAdminClient()
  const { error: parentError } = await supabase
    .from("Parents")
    .update({ stripe_customer_id: stripeCustomerId })
    .eq("parent_id", parentId)

  if (parentError) {
    throw new Error(parentError.message)
  }

  const { error } = await supabase
    .from("CheerEnrollments")
    .update({ stripe_customer_id: stripeCustomerId })
    .eq("enrollment_id", enrollmentId)

  if (error) {
    throw new Error(error.message)
  }
}

async function persistCheerSubscriptions({
  enrollmentId,
  customerId,
  tuitionSubscription,
  feeSubscription,
  paymentStatus,
  eventType,
}: {
  enrollmentId: string | number
  customerId?: string | null
  tuitionSubscription: Stripe.Subscription
  feeSubscription: Stripe.Subscription
  paymentStatus?: string | null
  eventType?: Stripe.Event.Type
}) {
  const supabase = createAdminClient()
  const combinedStatus = getCombinedSubscriptionStatus(
    tuitionSubscription,
    feeSubscription
  )
  const { data: current, error: currentError } = await supabase
    .from("CheerEnrollments")
    .select("status,payment_status")
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (currentError) {
    throw new Error(currentError.message)
  }

  const period = getSubscriptionPeriod(tuitionSubscription)
  const normalizedPaymentStatus =
    combinedStatus === "past_due" || combinedStatus === "unpaid"
      ? "payment_failed"
      : normalizeEnrollmentPaymentStatus(paymentStatus)
  // Both are paid up again, even if no payment event said so (credit, a voided
  // invoice, or a payment recorded by hand). The old failure is over.
  const settledFailure =
    current?.payment_status === "payment_failed" &&
    ["active", "trialing"].includes(combinedStatus)
  const update = {
    stripe_customer_id:
      customerId ??
      getStripeId(tuitionSubscription.customer) ??
      getStripeId(feeSubscription.customer),
    tuition_subscription_id: tuitionSubscription.id,
    fee_subscription_id: feeSubscription.id,
    subscription_status: combinedStatus,
    current_period_start: period.currentPeriodStart,
    current_period_end: period.currentPeriodEnd,
    // Billing details stay current on a closed enrollment, but a Stripe event
    // never reopens one that staff canceled or denied.
    status: isClosedEnrollment(current?.status)
      ? (current!.status as string)
      : getEnrollmentLifecycleStatus(
          tuitionSubscription,
          feeSubscription,
          eventType
        ),
    // Subscription-only events contain no new payment result.
    ...(normalizedPaymentStatus || settledFailure
      ? { payment_status: normalizedPaymentStatus }
      : {}),
  }
  const { data, error } = await supabase
    .from("CheerEnrollments")
    .update(update)
    .eq("enrollment_id", enrollmentId)
    .select("enrollment_id,athlete_id,status")
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }

  if (!data) {
    throw new Error(`Cheer enrollment ${enrollmentId} was not found.`)
  }

  if (data.status !== update.status) {
    throw new Error(
      `Cheer enrollment status did not update. Expected ${update.status}, received ${
        data.status ?? "null"
      }.`
    )
  }

  await saveScheduledEnd({
    kind: "cheer",
    enrollmentId,
    subscriptions: [tuitionSubscription, feeSubscription],
  })

  if (isClosedEnrollment(update.status) && eventType === "checkout.session.completed") {
    console.error("[persistCheerSubscriptions] A family subscribed to a closed cheer enrollment. Cancel the subscriptions or reopen the enrollment.", {
      enrollmentId,
      subscriptionIds: [tuitionSubscription.id, feeSubscription.id],
    })
  }

  // Cheer no longer covers this athlete's classes.
  if (isClosedEnrollment(update.status) && data.athlete_id !== null && data.athlete_id !== undefined) {
    await endClassPaymentWaiver(data.athlete_id)
  }

  if (update.status === "active") {
    if (data.athlete_id === null || data.athlete_id === undefined) {
      throw new Error(`Cheer enrollment ${enrollmentId} is missing its athlete.`)
    }

    let cancellationRecorded =
      tuitionSubscription.metadata.class_cancellation_requested === "true"

    await cancelClassSubscriptionsForAthlete(data.athlete_id, {
      beforeCancel: async () => {
        if (cancellationRecorded) {
          return
        }

        // Record this before class billing IDs are cleared so the checkout
        // return can show the notice when a webhook finishes first or a
        // partial cancellation needs to be retried.
        await getStripe().subscriptions.update(tuitionSubscription.id, {
          metadata: { class_cancellation_requested: "true" },
        })
        cancellationRecorded = true
      },
    })
  }
}

async function finalizeCheerCheckout({
  enrollmentId,
  customerId,
  tuitionSubscription,
  feeSubscription,
  paymentStatus,
  alreadyCompleted,
}: {
  enrollmentId: string | number
  customerId?: string | null
  tuitionSubscription: Stripe.Subscription
  feeSubscription: Stripe.Subscription
  paymentStatus?: string | null
  alreadyCompleted: boolean
}) {
  await persistCheerSubscriptions({
    enrollmentId,
    customerId,
    tuitionSubscription,
    feeSubscription,
    paymentStatus,
    // Only the first completion activates the enrollment by itself. After
    // that, the subscriptions decide, so an overdue one stays overdue.
    eventType: alreadyCompleted ? undefined : "checkout.session.completed",
  })
}

async function getCheckoutPaymentMethodId({
  stripe,
  session,
  subscription,
  customerId,
}: {
  stripe: Stripe
  session: Stripe.Checkout.Session
  subscription: Stripe.Subscription
  customerId: string
}) {
  const subscriptionPaymentMethodId = getStripeId(
    subscription.default_payment_method
  )

  if (subscriptionPaymentMethodId) {
    return subscriptionPaymentMethodId
  }

  const setupIntentId = getStripeId(session.setup_intent)

  if (setupIntentId) {
    const setupIntent = await stripe.setupIntents.retrieve(setupIntentId)
    const setupPaymentMethodId = getStripeId(setupIntent.payment_method)

    if (setupPaymentMethodId) {
      return setupPaymentMethodId
    }
  }

  const customer = await stripe.customers.retrieve(customerId)

  if (!("deleted" in customer && customer.deleted)) {
    return getStripeId(customer.invoice_settings.default_payment_method)
  }

  return null
}

async function findExistingFeeSubscription({
  stripe,
  customerId,
  enrollmentId,
  checkoutSessionId,
}: {
  stripe: Stripe
  customerId: string
  enrollmentId: string
  checkoutSessionId: string
}) {
  const subscriptions = await stripe.subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 100,
  })

  return (
    subscriptions.data.find(
      (subscription) =>
        subscription.metadata?.enrollment_kind === "cheer" &&
        subscription.metadata?.cheer_enrollment_id === enrollmentId &&
        subscription.metadata?.subscription_role === "fee" &&
        subscription.metadata?.checkout_session_id === checkoutSessionId
    ) ?? null
  )
}

export async function getCheerCheckoutFeeProration({
  customerId,
  feePriceId,
  billingAnchor,
}: {
  customerId: string
  feePriceId: string
  billingAnchor: number
}) {
  // Checkout has one subscription anchor. Use Stripe's fee calculation for
  // the 15th as a one-time item alongside tuition, which renews on the 1st.
  const preview = await getStripe().invoices.createPreview({
    customer: customerId,
    discounts: "",
    subscription_details: {
      items: [{ price: feePriceId, quantity: 1 }],
      billing_cycle_anchor: billingAnchor,
      proration_behavior: "create_prorations",
    },
  })
  const feeLine = preview.lines.data.find(
    (line) =>
      line.parent?.subscription_item_details?.proration &&
      getStripeId(line.pricing?.price_details?.price) === feePriceId &&
      line.period.end === billingAnchor
  )
  const productId = feeLine?.pricing?.price_details?.product

  if (!feeLine || !productId || feeLine.amount < 0) {
    throw new Error("Stripe could not calculate the prorated cheer fee.")
  }

  const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = {
    price_data: {
      currency: feeLine.currency,
      product: productId,
      unit_amount: feeLine.amount,
    },
    quantity: 1,
  }

  return {
    lineItem,
    periodStart: feeLine.period.start,
    periodEnd: feeLine.period.end,
  }
}

/**
 * Splits a paid cheer Checkout into tuition and fee subscriptions and saves
 * them. Returns false when its subscription has already ended: a late webhook
 * or an old confirmation link must not activate the enrollment again.
 */
export async function splitAndFinalizeCheerCheckout({
  session,
  enrollmentId,
  tuitionPriceId,
  feePriceId,
}: {
  session: Stripe.Checkout.Session
  enrollmentId: string
  tuitionPriceId: string
  feePriceId: string
}) {
  const subscriptionId = getStripeId(session.subscription)
  const customerId = getStripeId(session.customer)

  if (!subscriptionId || !customerId) {
    throw new Error(
      "Completed cheer Checkout session is missing its subscription or customer."
    )
  }

  const prepaidFeeEnd = session.metadata?.fee_proration_end
    ? Number(session.metadata.fee_proration_end)
    : null

  if (
    prepaidFeeEnd !== null &&
    (!Number.isSafeInteger(prepaidFeeEnd) || prepaidFeeEnd <= 0)
  ) {
    throw new Error("Completed cheer Checkout has an invalid fee proration period.")
  }

  const stripe = getStripe()
  let tuitionSubscription = await stripe.subscriptions.retrieve(subscriptionId)

  if (isEndedSubscription(tuitionSubscription.status)) {
    return false
  }

  const tuitionItems = tuitionSubscription.items.data.filter(
    (item) => item.price.id === tuitionPriceId
  )
  const feeItems = tuitionSubscription.items.data.filter(
    (item) => item.price.id === feePriceId
  )

  if (!tuitionItems.length) {
    throw new Error("The cheer Checkout subscription is missing tuition.")
  }

  await Promise.all(
    feeItems.map((item) =>
      stripe.subscriptionItems.del(
        item.id,
        {
          proration_behavior: "none",
        },
        {
          idempotencyKey: `cheer-remove-fee:${enrollmentId}:${item.id}`,
        }
      )
    )
  )

  if (feeItems.length) {
    tuitionSubscription = await stripe.subscriptions.retrieve(subscriptionId)
  }

  // Once the fee subscription exists this Checkout was already completed, so a
  // retried webhook or a reopened confirmation link must not change the card
  // the family has chosen since.
  const existingFeeSubscription = await findExistingFeeSubscription({
    stripe,
    customerId,
    enrollmentId,
    checkoutSessionId: session.id,
  })
  const paymentMethodId = existingFeeSubscription
    ? null
    : await getCheckoutPaymentMethodId({
        stripe,
        session,
        subscription: tuitionSubscription,
        customerId,
      })

  if (paymentMethodId) {
    await stripe.customers.update(customerId, {
      invoice_settings: { default_payment_method: paymentMethodId },
    })
  }

  const feeMetadata = {
    ...tuitionSubscription.metadata,
    enrollment_kind: "cheer",
    cheer_enrollment_id: enrollmentId,
    subscription_role: "fee",
    checkout_session_id: session.id,
  }
  const prepaidPeriodElapsed =
    prepaidFeeEnd !== null && prepaidFeeEnd <= Math.floor(Date.now() / 1000)
  const feeBillingAnchor =
    prepaidFeeEnd !== null && !prepaidPeriodElapsed
      ? prepaidFeeEnd
      : getNextBillingAnchorUnix(15)
  const feeSubscription =
    existingFeeSubscription ??
    (await stripe.subscriptions.create(
      {
        application_fee_percent: 1.5,
        customer: customerId,
        items: [{ price: feePriceId, quantity: 1 }],
        billing_cycle_anchor: feeBillingAnchor,
        // The initial fee period was collected in Checkout. If completion is
        // delayed past it, bill only the time after that prepaid period.
        proration_behavior: prepaidPeriodElapsed ? "create_prorations" : "none",
        ...(prepaidFeeEnd !== null && prepaidPeriodElapsed
          ? { backdate_start_date: prepaidFeeEnd }
          : {}),
        ...(paymentMethodId
          ? { default_payment_method: paymentMethodId }
          : {}),
        metadata: feeMetadata,
      },
      {
        idempotencyKey: `cheer-fee-subscription:${enrollmentId}:${session.id}`,
      }
    ))

  await finalizeCheerCheckout({
    enrollmentId,
    customerId,
    tuitionSubscription,
    feeSubscription,
    paymentStatus: session.payment_status ?? null,
    alreadyCompleted: Boolean(existingFeeSubscription),
  })

  return true
}

function assertCompletedCheerCheckoutSession({
  session,
  enrollmentId,
  customerId,
}: {
  session: Stripe.Checkout.Session
  enrollmentId: string
  customerId: string
}) {
  if (
    session.status !== "complete" ||
    !["paid", "no_payment_required"].includes(session.payment_status)
  ) {
    throw new Error("The cheer Checkout session is not complete yet.")
  }

  if (
    session.metadata?.enrollment_kind !== "cheer" ||
    session.metadata.cheer_enrollment_id !== enrollmentId
  ) {
    throw new Error("The cheer Checkout session does not match this enrollment.")
  }

  if (getStripeId(session.customer) !== customerId) {
    throw new Error("The cheer Checkout session does not match this customer.")
  }

  if (
    !session.metadata.tuition_price_id ||
    !session.metadata.fee_price_id
  ) {
    throw new Error("The cheer Checkout session is missing billing metadata.")
  }
}

export async function finalizeCompletedCheerCheckoutSession({
  sessionId,
  enrollmentId,
  customerId,
}: {
  sessionId: string
  enrollmentId: string
  customerId: string
}) {
  const stripe = getStripe()
  const session = await stripe.checkout.sessions.retrieve(sessionId)

  assertCompletedCheerCheckoutSession({
    session,
    enrollmentId,
    customerId,
  })

  const finalized = await splitAndFinalizeCheerCheckout({
    session,
    enrollmentId,
    tuitionPriceId: session.metadata!.tuition_price_id!,
    feePriceId: session.metadata!.fee_price_id!,
  })

  if (!finalized) {
    throw new Error("This cheer subscription has been cancelled.")
  }

  // Read the durable marker after finalization to cover a concurrent webhook
  // using a different copy of the subscription.
  const tuitionSubscription = await stripe.subscriptions.retrieve(
    getStripeId(session.subscription)!
  )
  return {
    classSubscriptionsCanceled:
      tuitionSubscription.metadata.class_cancellation_requested === "true",
  }
}

export async function recoverCompletedCheerCheckout({
  enrollmentId,
  customerId,
}: {
  enrollmentId: string
  customerId: string
}) {
  const stripe = getStripe()
  const sessions = await stripe.checkout.sessions.list({
    customer: customerId,
    status: "complete",
    limit: 100,
  })

  for (const session of sessions.data) {
    if (!session.subscription || !isForEnrollment(session.metadata, "cheer", enrollmentId)) {
      continue
    }

    assertCompletedCheerCheckoutSession({
      session,
      enrollmentId,
      customerId,
    })

    // A re-approved enrollment also has sessions whose subscriptions ended.
    const finalized = await splitAndFinalizeCheerCheckout({
      session,
      enrollmentId,
      tuitionPriceId: session.metadata!.tuition_price_id!,
      feePriceId: session.metadata!.fee_price_id!,
    })

    if (finalized) {
      return session.id
    }
  }

  return false
}

export async function findCheerEnrollmentIdBySubscription(
  subscriptionId: string
) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("CheerEnrollments")
    .select("enrollment_id")
    .or(
      `tuition_subscription_id.eq.${subscriptionId},fee_subscription_id.eq.${subscriptionId}`
    )
    .limit(1)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }

  return data?.enrollment_id ? String(data.enrollment_id) : null
}

export async function updateCheerEnrollmentFromSubscription({
  enrollmentId,
  customerId,
  subscription,
  paymentStatus,
}: {
  enrollmentId: string | number
  customerId?: string | null
  subscription: Stripe.Subscription
  paymentStatus?: string | null
}) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("CheerEnrollments")
    .select("enrollment_id,tuition_subscription_id,fee_subscription_id")
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }

  const enrollment = data as CheerEnrollmentRecord | null

  if (!enrollment) {
    // Failing here would only make Stripe resend an event nothing can use.
    console.error("[updateCheerEnrollmentFromSubscription] A subscription names an enrollment that no longer exists. If it is still running, cancel it on the admin Billing page.", {
      enrollmentId,
      subscriptionId: subscription.id,
      status: subscription.status,
    })
    return
  }

  const role =
    getCheerSubscriptionRole(subscription) ??
    (enrollment.tuition_subscription_id === subscription.id
      ? "tuition"
      : enrollment.fee_subscription_id === subscription.id
        ? "fee"
        : null)

  if (!role) {
    console.warn("[updateCheerEnrollmentFromSubscription] A subscription names this enrollment but not whether it is tuition or the fee, so it was not saved. Link it on the admin Billing page.", {
      enrollmentId,
      subscriptionId: subscription.id,
      status: subscription.status,
    })
    return
  }

  const savedSubscriptionId =
    role === "tuition"
      ? enrollment.tuition_subscription_id
      : enrollment.fee_subscription_id

  if (savedSubscriptionId !== subscription.id) {
    // A late event for a subscription this enrollment has moved on from.
    if (isEndedSubscription(subscription.status)) {
      return
    }

    if (await isSubscriptionRunning(savedSubscriptionId)) {
      console.error("[updateCheerEnrollmentFromSubscription] A second subscription is running for this enrollment. Cancel one of them in Stripe.", {
        enrollmentId,
        role,
        savedSubscriptionId,
        subscriptionId: subscription.id,
      })
      return
    }
  }

  const tuitionSubscriptionId =
    role === "tuition"
      ? subscription.id
      : enrollment.tuition_subscription_id ?? null
  const feeSubscriptionId =
    role === "fee" ? subscription.id : enrollment.fee_subscription_id ?? null

  if (!tuitionSubscriptionId || !feeSubscriptionId) {
    const { error: partialUpdateError } = await supabase
      .from("CheerEnrollments")
      .update({
        stripe_customer_id: customerId ?? getStripeId(subscription.customer),
        ...(role === "tuition"
          ? { tuition_subscription_id: subscription.id }
          : { fee_subscription_id: subscription.id }),
      })
      .eq("enrollment_id", enrollmentId)

    if (partialUpdateError) {
      throw new Error(partialUpdateError.message)
    }

    return
  }

  const stripe = getStripe()
  const [tuitionSubscription, feeSubscription] = await Promise.all([
    role === "tuition"
      ? subscription
      : stripe.subscriptions.retrieve(tuitionSubscriptionId),
    role === "fee"
      ? subscription
      : stripe.subscriptions.retrieve(feeSubscriptionId),
  ])

  await persistCheerSubscriptions({
    enrollmentId,
    customerId,
    tuitionSubscription,
    feeSubscription,
    paymentStatus,
  })
}
