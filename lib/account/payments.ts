import "server-only"

import { normalizeProgramType } from "@/lib/programs"
import Stripe from "stripe"

import { getAccountSession, getParentForUser } from "@/lib/account/auth"
import { resolveBillingDay } from "@/lib/account/data"
import { fetchAllRows } from "@/lib/account/pagination"
import { isEndedSubscription, isOverdueSubscription } from "@/lib/account/customer-billing-types"
import { CLASS_PAYMENT_WAIVER_CHEER_STATUSES, ENROLLED_STATUSES } from "@/lib/account/parent-enrollments"
import { saveScheduledEnd } from "@/lib/account/scheduled-end"
import {
  cancelSubscriptionNow,
  expireOpenCheckouts,
  getRunningSubscriptions,
  isClosedEnrollment,
  isForEnrollment,
  isSubscriptionRunning,
} from "@/lib/account/subscription-state"
import type {
  AthleteRecord,
  ClassRecord,
  EnrollmentRecord,
  ParentRecord,
} from "@/lib/account/types"
import { createAdminClient } from "@/lib/supabase/admin"
import { getPeriodDate, getStripe } from "@/lib/stripe/server"

const paymentEnrollmentSelect = `
  enrollment_id,
  class_id,
  schedule_id,
  athlete_id,
  parent_id,
  status,
  stripe_customer_id,
  stripe_subscription_id,
  subscription_status,
  current_period_start,
  current_period_end,
  payment_status,
  Athletes(
    athlete_id,
    first_name,
    last_name,
    user_id,
    parent_id,
    Parents(parent_id, user_id, first_name, last_name, email, stripe_customer_id)
  ),
  ClassSchedules(
    schedule_id,
    class_id,
    day_of_week,
    start_time,
    end_time,
    Classes(class_id, class_name, type, program_type, billing_day, stripe_price_id)
  )
`

function firstRelation<T>(value: T | T[] | null | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export function normalizeEnrollmentPaymentStatus(
  paymentStatus: string | null | undefined
) {
  return paymentStatus === "no_payment_required"
    ? "upcoming"
    : paymentStatus ?? null
}

type ParentEnrollmentPaymentContext = {
  userId: string
  enrollment: EnrollmentRecord
  athlete: AthleteRecord
  parent: ParentRecord
  classRecord: ClassRecord
  scheduleId: string
}

export async function getParentEnrollmentPaymentContext(
  enrollmentId: string
): Promise<ParentEnrollmentPaymentContext> {
  const session = await getAccountSession()

  if (!session?.userId) {
    throw new Error("You must be signed in.")
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("Enrollments")
    .select(paymentEnrollmentSelect)
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (error) {
    throw new Error(
      "Enrollment billing columns are missing. Apply the enrollment billing migration before creating Stripe sessions."
    )
  }

  const enrollment = data as EnrollmentRecord | null

  if (!enrollment) {
    throw new Error("Enrollment was not found.")
  }

  const athlete = firstRelation(enrollment.Athletes)
  const classSchedule = firstRelation(enrollment.ClassSchedules)
  const classRecord = firstRelation(classSchedule?.Classes)

  if (!athlete) {
    throw new Error("Enrollment is missing its athlete record.")
  }

  if (!classSchedule) {
    throw new Error("Enrollment is missing its class schedule record.")
  }

  if (!classRecord) {
    throw new Error("Enrollment is missing its class record.")
  }

  const familyUserId = session.primaryUserId ?? session.userId
  const linkedParent = firstRelation(athlete.Parents)

  // Decide ownership from the athlete's own records only. The signed-in
  // family's parent record always matches itself, so it proves nothing.
  if (athlete.user_id !== familyUserId && linkedParent?.user_id !== familyUserId) {
    throw new Error("This enrollment does not belong to your account.")
  }

  // Never bill through a parent record that belongs to a different sign-in.
  const parent =
    linkedParent && (!linkedParent.user_id || linkedParent.user_id === familyUserId)
      ? linkedParent
      : await getParentForUser(familyUserId)

  if (!parent) {
    throw new Error("Parent account was not found.")
  }

  return {
    userId: session.userId,
    enrollment,
    athlete,
    parent,
    classRecord,
    scheduleId: String(classSchedule.schedule_id),
  }
}

export function ensureApprovedEnrollment(enrollment: EnrollmentRecord) {
  if (enrollment.status !== "approved") {
    throw new Error("Only approved enrollments can start a subscription.")
  }
}

/** An approved or active cheer enrollment covers the athlete's class fees. */
export async function hasClassPaymentWaiver(athleteId: string | number) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("CheerEnrollments")
    .select("enrollment_id")
    .eq("athlete_id", athleteId)
    .in("status", CLASS_PAYMENT_WAIVER_CHEER_STATUSES)
    .limit(1)

  if (error) {
    throw new Error(`Unable to determine whether class payment is required: ${error.message}`)
  }

  return Boolean(data?.length)
}

export async function ensureClassPaymentRequired(athleteId: string | number) {
  if (await hasClassPaymentWaiver(athleteId)) {
    throw new Error(
      "Payment is not required for this class because the athlete has an approved or active cheer enrollment."
    )
  }
}

/** Returns false when the subscription had already ended. */
async function cancelClassSubscription({
  subscriptionId,
  enrollmentId,
  athleteId,
}: {
  subscriptionId: string
  enrollmentId: string | number
  athleteId: string | number
}) {
  const subscription = await getStripe().subscriptions.retrieve(subscriptionId)
  const metadata = subscription.metadata

  if (
    metadata.enrollment_kind === "cheer" ||
    metadata.cheer_enrollment_id ||
    (metadata.enrollment_id && metadata.enrollment_id !== String(enrollmentId)) ||
    (metadata.athlete_id && metadata.athlete_id !== String(athleteId))
  ) {
    throw new Error(`Class subscription ${subscriptionId} does not match this athlete's enrollment.`)
  }

  const wasRunning = !isEndedSubscription(subscription.status)
  await cancelSubscriptionNow(subscription)
  return wasRunning
}

/**
 * Marks an athlete's classes as covered by cheer and ends their class billing.
 * Returns how many class subscriptions were canceled.
 */
export async function cancelClassSubscriptionsForAthlete(
  athleteId: string | number,
  { beforeCancel }: { beforeCancel?: () => Promise<void> } = {}
) {
  const supabase = createAdminClient()
  const enrollments = await fetchAllRows<EnrollmentRecord>((from, to) =>
    supabase
      .from("Enrollments")
      .select("enrollment_id,stripe_customer_id,stripe_subscription_id", { count: from === 0 ? "exact" : undefined })
      .eq("athlete_id", athleteId)
      .in("status", ENROLLED_STATUSES)
      .order("enrollment_id", { ascending: true })
      .range(from, to)
  )

  let canceledCount = 0

  for (const enrollment of enrollments) {
    // Persist the waiver before canceling Stripe so its cancellation webhook
    // cannot deactivate the class. Keep the subscription ID until cleanup
    // succeeds so a failed cancellation or database write can be retried.
    const { data: waivedEnrollment, error: waiverError } = await supabase
      .from("Enrollments")
      .update({ status: "active", payment_status: "payment_not_required" })
      .eq("enrollment_id", enrollment.enrollment_id)
      .eq("athlete_id", athleteId)
      .in("status", ENROLLED_STATUSES)
      .select("enrollment_id,stripe_subscription_id")
      .maybeSingle()

    if (waiverError) {
      throw new Error(waiverError.message)
    }

    if (!waivedEnrollment) {
      continue
    }

    // A class Checkout page left open would charge for a class that is now free.
    await expireOpenCheckouts(enrollment.stripe_customer_id, "class", enrollment.enrollment_id)

    const subscriptionId = waivedEnrollment.stripe_subscription_id as string | null

    if (subscriptionId) {
      await beforeCancel?.()
      if (await cancelClassSubscription({ subscriptionId, enrollmentId: enrollment.enrollment_id, athleteId })) {
        canceledCount += 1
      }
    }

    let cleanup = supabase
      .from("Enrollments")
      .update({
        stripe_subscription_id: null,
        subscription_status: null,
        current_period_start: null,
        current_period_end: null,
      })
      .eq("enrollment_id", enrollment.enrollment_id)
      .eq("athlete_id", athleteId)
      .eq("status", "active")
      .eq("payment_status", "payment_not_required")

    cleanup = subscriptionId
      ? cleanup.eq("stripe_subscription_id", subscriptionId)
      : cleanup.is("stripe_subscription_id", null)

    const { error: cleanupError } = await cleanup

    if (cleanupError) {
      throw new Error(cleanupError.message)
    }
  }

  return canceledCount
}

/**
 * Asks for class payment again once no approved or active cheer enrollment
 * covers the athlete. Their classes go back to "approved", which keeps their
 * spot on the roster. Returns how many classes now need payment.
 */
export async function endClassPaymentWaiver(athleteId: string | number) {
  if (await hasClassPaymentWaiver(athleteId)) {
    return 0
  }

  const { data, error } = await createAdminClient()
    .from("Enrollments")
    .update({ status: "approved", payment_status: null })
    .eq("athlete_id", athleteId)
    .eq("status", "active")
    .eq("payment_status", "payment_not_required")
    // A class whose old subscription was never cleaned up is still billed by it.
    .is("stripe_subscription_id", null)
    .select("enrollment_id")

  if (error) {
    throw new Error(error.message)
  }

  return data?.length ?? 0
}

/**
 * Forgets a subscription or cheer waiver that has ended so the family can pay
 * again. Does nothing while Stripe can still charge for the subscription.
 */
export async function clearEndedClassBilling(enrollmentId: string | number) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("Enrollments")
    .select("athlete_id,stripe_subscription_id,payment_status")
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }

  if (!data) {
    return
  }

  const subscriptionId = data.stripe_subscription_id as string | null
  const hasEndedBilling = subscriptionId
    ? !(await isSubscriptionRunning(subscriptionId))
    : data.payment_status === "payment_not_required" && !(await hasClassPaymentWaiver(data.athlete_id))

  if (!hasEndedBilling) {
    return
  }

  const update = supabase
    .from("Enrollments")
    .update({
      stripe_subscription_id: null,
      subscription_status: null,
      current_period_start: null,
      current_period_end: null,
      payment_status: null,
    })
    .eq("enrollment_id", enrollmentId)
  const { error: updateError } = await (subscriptionId
    ? update.eq("stripe_subscription_id", subscriptionId)
    : update.is("stripe_subscription_id", null))

  if (updateError) {
    throw new Error(updateError.message)
  }
}

/**
 * Makes sure a new class Checkout cannot charge a family twice. Throws when
 * Stripe already has a running subscription for this enrollment.
 */
export async function prepareClassCheckout({
  enrollment,
  customerId,
}: {
  enrollment: EnrollmentRecord
  customerId: string
}) {
  const enrollmentId = enrollment.enrollment_id

  if (await isSubscriptionRunning(enrollment.stripe_subscription_id)) {
    throw new Error(
      "This enrollment already has a subscription. Manage it under Subscriptions & Payments."
    )
  }

  // The family may have paid already without it being saved here. Save that
  // subscription instead of starting another one.
  const customerIds = [customerId, enrollment.stripe_customer_id].filter(
    (id): id is string => Boolean(id)
  )
  const unsaved = (await getRunningSubscriptions(customerIds)).find((subscription) =>
    isForEnrollment(subscription.metadata, "class", enrollmentId)
  )

  if (unsaved) {
    await updateEnrollmentFromSubscription({ enrollmentId, subscription: unsaved })
    throw new Error(
      "This class already has a subscription. Refresh the page to see its current status."
    )
  }

  await clearEndedClassBilling(enrollmentId)
  await expireOpenCheckouts(customerId, "class", enrollmentId)
}

export function getClassBillingConfig(classRecord: ClassRecord) {
  const billingDay = resolveBillingDay(classRecord)
  const programType = normalizeProgramType(
    classRecord.program_type ?? classRecord.type ?? null
  )

  if (!classRecord.stripe_price_id) {
    throw new Error(
      "This class needs a Stripe monthly price ID before payments can start."
    )
  }

  if (billingDay !== 1 && billingDay !== 15) {
    throw new Error(
      "This class needs a program type or billing day before payments can start."
    )
  }

  const monthlyBillingDay: 1 | 15 = billingDay

  if (!programType) {
    throw new Error("This class needs a program type before payments can start.")
  }

  return {
    stripePriceId: classRecord.stripe_price_id,
    billingDay: monthlyBillingDay,
    programType,
  }
}

export type MultiAthleteDiscountTier = "2" | "3+"

function getMultiAthleteDiscountTier(
  activeEnrollmentCount: number
): MultiAthleteDiscountTier | null {
  if (activeEnrollmentCount < 1) {
    return null
  }

  return activeEnrollmentCount === 1 ? "2" : "3+"
}

export async function getMultiAthleteCouponId({
  parentId,
  classId,
}: {
  parentId: string | number
  classId: string | number
}): Promise<string | null> {
  const supabase = createAdminClient()
  const { count, error: enrollmentError } = await supabase
    .from("Enrollments")
    .select("enrollment_id", { count: "exact", head: true })
    .eq("parent_id", parentId)
    .eq("status", "active")

  if (enrollmentError) {
    throw new Error(
      `Unable to determine the multi-athlete discount: ${enrollmentError.message}`
    )
  }

  const tier = getMultiAthleteDiscountTier(count ?? 0)

  return tier ? findMultiAthleteCouponId(tier, classId) : null
}

/** The coupon configured for a discount tier. "3+" coupons are set per class. */
export async function findMultiAthleteCouponId(
  athleteCount: MultiAthleteDiscountTier,
  classId: string | number
): Promise<string> {
  let couponQuery = createAdminClient()
    .from("Coupons")
    .select("stripe_coupon_id")
    .eq("athlete_count", athleteCount)

  if (athleteCount === "3+") {
    couponQuery = couponQuery.eq("class_id", classId)
  }

  const { data: coupon, error: couponError } =
    await couponQuery.maybeSingle()

  if (couponError) {
    throw new Error(
      `Unable to find the multi-athlete coupon: ${couponError.message}`
    )
  }

  const stripeCouponId =
    typeof coupon?.stripe_coupon_id === "string"
      ? coupon.stripe_coupon_id.trim()
      : ""

  if (!stripeCouponId) {
    throw new Error(
      athleteCount === "3+"
        ? "No 3+-athlete coupon is configured for this class."
        : "No 2-athlete coupon is configured."
    )
  }

  return stripeCouponId
}

export async function saveStripeCustomerId({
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
    .from("Enrollments")
    .update({ stripe_customer_id: stripeCustomerId })
    .eq("enrollment_id", enrollmentId)

  if (error) {
    throw new Error(error.message)
  }
}

type EnrollmentLifecycleStatus = "active" | "inactive" | "canceled"

function getEnrollmentStatusFromSubscription(
  subscriptionStatus: Stripe.Subscription.Status,
  eventType?: Stripe.Event.Type
): EnrollmentLifecycleStatus {
  if (eventType === "customer.subscription.deleted") {
    return "canceled"
  }

  // A retried or late event must not reactivate a subscription that has since
  // become overdue.
  if (eventType === "checkout.session.completed" && !isOverdueSubscription(subscriptionStatus)) {
    return "active"
  }

  if (subscriptionStatus === "active" || subscriptionStatus === "trialing") {
    return "active"
  }

  if (subscriptionStatus === "canceled") {
    return "canceled"
  }

  return "inactive"
}

type SubscriptionUpdate = {
  enrollmentId: string | number
  customerId?: string | null
  subscription: Stripe.Subscription
  paymentStatus?: string | null
  eventType?: Stripe.Event.Type
}

/**
 * Saves a subscription's current state on its class enrollment. Stripe sends
 * several events for one checkout at the same moment, so another can save
 * between this one's read and write. Start over then instead of losing what
 * this event says; if it keeps happening, throwing makes Stripe send it again.
 */
export async function updateEnrollmentFromSubscription(update: SubscriptionUpdate) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await saveSubscriptionOnEnrollment(update)) return
  }

  throw new Error(`Enrollment ${update.enrollmentId} kept changing while its subscription was saved.`)
}

/** Returns false when the enrollment changed after it was read. */
async function saveSubscriptionOnEnrollment({
  enrollmentId,
  customerId,
  subscription,
  paymentStatus,
  eventType,
}: SubscriptionUpdate): Promise<boolean> {
  const supabase = createAdminClient()
  const { data: enrollment, error: enrollmentError } = await supabase
    .from("Enrollments")
    .select("enrollment_id,athlete_id,status,stripe_subscription_id,payment_status")
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (enrollmentError) {
    throw new Error(enrollmentError.message)
  }

  if (!enrollment) {
    // Failing here would only make Stripe resend an event nothing can use.
    console.error("[updateEnrollmentFromSubscription] A subscription names an enrollment that no longer exists. If it is still running, cancel it on the admin Billing page.", {
      enrollmentId,
      subscriptionId: subscription.id,
      status: subscription.status,
    })
    return true
  }

  const savedSubscriptionId = enrollment.stripe_subscription_id as string | null
  const isSavedSubscription = savedSubscriptionId === subscription.id

  // A late event for a subscription this enrollment has already moved on from.
  if (!isSavedSubscription && isEndedSubscription(subscription.status)) {
    return true
  }

  if (enrollment.payment_status === "payment_not_required") {
    if (subscription.status === "canceled") {
      return true
    }

    if (await hasClassPaymentWaiver(enrollment.athlete_id)) {
      // A class Checkout opened before cheer approval can finish after the
      // waiver. Cancel that arriving subscription instead of orphaning it.
      if (!isSavedSubscription) {
        console.error("[updateEnrollmentFromSubscription] Canceling a new subscription for a class covered by cheer. Check whether its first payment needs a refund.", {
          enrollmentId,
          subscriptionId: subscription.id,
        })
      }
      await cancelClassSubscription({ subscriptionId: subscription.id, enrollmentId, athleteId: enrollment.athlete_id })
      return true
    }

    // The cheer enrollment that covered this class has ended, so this is a
    // real payment. Drop the old waiver and save the subscription.
    const { error: waiverError } = await supabase
      .from("Enrollments")
      .update({ payment_status: null })
      .eq("enrollment_id", enrollmentId)
      .eq("payment_status", "payment_not_required")

    if (waiverError) {
      throw new Error(waiverError.message)
    }
  }

  if (savedSubscriptionId && !isSavedSubscription && (await isSubscriptionRunning(savedSubscriptionId))) {
    console.error("[updateEnrollmentFromSubscription] A second subscription is running for this enrollment. Cancel one of them in Stripe.", {
      enrollmentId,
      savedSubscriptionId,
      subscriptionId: subscription.id,
    })
    return true
  }

  // Billing details stay current on a closed enrollment, but a Stripe event
  // never reopens one that staff canceled or denied.
  const closed = isClosedEnrollment(enrollment.status)
  const enrollmentStatus = closed
    ? (enrollment.status as string)
    : getEnrollmentStatusFromSubscription(subscription.status, eventType)

  if (closed && !isSavedSubscription) {
    console.error("[updateEnrollmentFromSubscription] A family subscribed to a closed enrollment. Cancel the subscription or reopen the enrollment.", {
      enrollmentId,
      subscriptionId: subscription.id,
    })
  }
  console.log("[updateEnrollmentFromSubscription]", {
    enrollmentId,
    subscriptionStatus: subscription.status,
    eventType,
    enrollmentStatus,
  })
  const period = {
    currentPeriodStart: null as string | null,
    currentPeriodEnd: null as string | null,
  }
  const subscriptionWithPeriod = subscription as Stripe.Subscription & {
    current_period_start?: number | null
    current_period_end?: number | null
  }
  const firstItem = subscription.items.data[0] as
    | (Stripe.SubscriptionItem & {
        current_period_start?: number | null
        current_period_end?: number | null
      })
    | undefined

  period.currentPeriodStart = getPeriodDate(
    subscriptionWithPeriod.current_period_start ??
      firstItem?.current_period_start
  )
  period.currentPeriodEnd = getPeriodDate(
    subscriptionWithPeriod.current_period_end ?? firstItem?.current_period_end
  )

  // Paying an earlier invoice does not settle a subscription that is behind.
  const normalizedPaymentStatus =
    paymentStatus && ["past_due", "unpaid"].includes(subscription.status)
      ? "payment_failed"
      : normalizeEnrollmentPaymentStatus(paymentStatus)
  // Stripe only makes an overdue subscription active again once its invoice is
  // settled, which can happen without a payment event (credit, a voided
  // invoice, or a payment recorded by hand). The old failure is over.
  const settledFailure =
    enrollment.payment_status === "payment_failed" &&
    ["active", "trialing"].includes(subscription.status)
  let update = supabase
    .from("Enrollments")
    .update({
      stripe_customer_id:
        customerId ??
        (typeof subscription.customer === "string"
          ? subscription.customer
          : subscription.customer.id),
      stripe_subscription_id: subscription.id,
      subscription_status: subscription.status,
      current_period_start: period.currentPeriodStart,
      current_period_end: period.currentPeriodEnd,
      // Subscription-only events contain no new invoice payment result. The
      // last result still applies unless it was for a different subscription.
      ...(normalizedPaymentStatus !== null || !isSavedSubscription || settledFailure
        ? { payment_status: normalizedPaymentStatus }
        : {}),
      status: enrollmentStatus,
    })
    .eq("enrollment_id", enrollmentId)
    .or("payment_status.is.null,payment_status.neq.payment_not_required")

  update = savedSubscriptionId
    ? update.eq("stripe_subscription_id", savedSubscriptionId)
    : update.is("stripe_subscription_id", null)

  const { data, error } = await update
    .select("enrollment_id,status")
    .maybeSingle()

  console.log("[updateEnrollmentFromSubscription] result", {
    enrollmentId,
    error,
  })

  if (error) {
    throw new Error(error.message)
  }

  // Another event saved a subscription, or a concurrent cheer completion marked
  // the class free, after our read.
  if (!data) {
    return false
  }

  if (data.status !== enrollmentStatus) {
    throw new Error(
      `Enrollment status did not update. Expected ${enrollmentStatus}, received ${
        data.status ?? "null"
      }.`
    )
  }

  await saveScheduledEnd({ kind: "class", enrollmentId, subscriptions: [subscription] })
  return true
}
