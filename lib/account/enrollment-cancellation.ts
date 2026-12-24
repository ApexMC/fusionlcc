import "server-only"

import type Stripe from "stripe"

import { isMissingResource } from "@/lib/account/class-checkout"
import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import { cancelSubscriptionNow, getRunningSubscriptions, isForEnrollment } from "@/lib/account/subscription-state"
import { getStripe } from "@/lib/stripe/server"

export type EnrollmentBilling = {
  customerId: string | null
  /** The class subscription, or cheer tuition and the cheer fee. */
  subscriptionIds: string[]
}

export type CancelEnrollmentBillingResult =
  | { ok: false; message: string }
  /** `canceledIds` leaves out subscriptions that had already ended. */
  | { ok: true; canceledIds: string[] }

/** Null when Stripe has no such subscription. */
async function retrieveSubscription(subscriptionId: string) {
  try {
    return await getStripe().subscriptions.retrieve(subscriptionId)
  } catch (error) {
    if (isMissingResource(error)) return null
    throw error
  }
}

function namesAnotherEnrollment({ metadata }: Stripe.Subscription, kind: "class" | "cheer", enrollmentId: string) {
  return Boolean(metadata.cheer_enrollment_id || metadata.enrollment_id) && !isForEnrollment(metadata, kind, enrollmentId)
}

type EnrollmentBillingRef = {
  kind: "class" | "cheer"
  enrollmentId: string
  billing: EnrollmentBilling
}

/**
 * Everything Stripe can still charge for an enrollment: the saved
 * subscriptions, plus any that name it but were never saved, such as one half
 * of a cheer pair.
 */
async function getRunningBilling({ kind, enrollmentId, billing }: EnrollmentBillingRef) {
  const running = new Map<string, Stripe.Subscription>()
  const onCustomer = billing.customerId ? await getRunningSubscriptions([billing.customerId]) : []

  for (const subscription of onCustomer) {
    if (isForEnrollment(subscription.metadata, kind, enrollmentId)) running.set(subscription.id, subscription)
  }

  for (const subscriptionId of billing.subscriptionIds) {
    if (running.has(subscriptionId)) continue
    const subscription = await retrieveSubscription(subscriptionId)
    if (subscription && !isEndedSubscription(subscription.status)) running.set(subscription.id, subscription)
  }

  return [...running.values()]
}

/** Whether Stripe can still charge for an enrollment. Throws when Stripe cannot be reached. */
export async function hasRunningBilling(ref: EnrollmentBillingRef) {
  return (await getRunningBilling(ref)).length > 0
}

/**
 * Why an enrollment cannot go back to being a request, or null when it can. A
 * family can withdraw a request, which would leave its billing running.
 */
export async function checkReturnToPending(ref: EnrollmentBillingRef): Promise<string | null> {
  try {
    return (await hasRunningBilling(ref))
      ? "Stripe is still billing this enrollment, so it cannot go back to Pending. Set it to Canceled to end the billing first."
      : null
  } catch (error) {
    console.error("[checkReturnToPending] Stripe could not be checked.", { kind: ref.kind, enrollmentId: ref.enrollmentId, error })
    return "This enrollment's Stripe billing could not be checked, so nothing was changed. Please try again."
  }
}

/**
 * Ends everything Stripe can still charge for an enrollment staff are closing.
 * Call it before saving the status, and leave the status alone when it fails,
 * so a closed enrollment never keeps charging. Safe to repeat.
 */
export async function cancelEnrollmentBilling({
  kind,
  enrollmentId,
  billing,
}: EnrollmentBillingRef): Promise<CancelEnrollmentBillingResult> {
  let subscriptions: Stripe.Subscription[]

  try {
    subscriptions = await getRunningBilling({ kind, enrollmentId, billing })
  } catch (error) {
    console.error("[cancelEnrollmentBilling] Stripe could not be checked.", { kind, enrollmentId, error })
    return {
      ok: false,
      message: "This enrollment's Stripe billing could not be checked, so nothing was changed. Please try again.",
    }
  }

  // Check every one before canceling any: this cannot be undone.
  const mismatched = subscriptions.find((subscription) => namesAnotherEnrollment(subscription, kind, enrollmentId))
  if (mismatched) {
    return {
      ok: false,
      message: `Stripe says subscription ${mismatched.id} is for a different enrollment, so nothing was changed. Check it in Stripe first.`,
    }
  }

  // Try all of them, so one failure does not leave the other half charging.
  const results = await Promise.allSettled(subscriptions.map((subscription) => cancelSubscriptionNow(subscription)))
  const failed = subscriptions.filter((_, index) => results[index].status === "rejected")

  if (failed.length) {
    console.error("[cancelEnrollmentBilling] A subscription could not be canceled.", {
      kind,
      enrollmentId,
      subscriptionIds: failed.map((subscription) => subscription.id),
      errors: results.flatMap((result) => (result.status === "rejected" ? [result.reason] : [])),
    })
    return {
      ok: false,
      message: failed.length < subscriptions.length
        ? `Stripe canceled ${subscriptions.length - failed.length} of this enrollment's ${subscriptions.length} subscriptions, but ${failed.map((subscription) => subscription.id).join(", ")} is still running. Please try again to finish.`
        : "Stripe could not cancel this enrollment's billing, so its status was not changed. Please try again.",
    }
  }

  return { ok: true, canceledIds: subscriptions.map((subscription) => subscription.id) }
}

/** What staff read after closing an enrollment. Empty when nothing was running. */
export function describeCanceledBilling(canceledIds: string[]) {
  if (!canceledIds.length) return ""
  return canceledIds.length === 1
    ? " Its Stripe subscription was canceled."
    : ` Its ${canceledIds.length} Stripe subscriptions were canceled.`
}
