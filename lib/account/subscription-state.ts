import "server-only"

import type Stripe from "stripe"

import { isMissingResource } from "@/lib/account/class-checkout"
import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import { getStripe } from "@/lib/stripe/server"

const closedEnrollmentStatuses = ["canceled", "cancelled", "denied"]

/** Staff or Stripe ended this enrollment. Only staff can open it again. */
export function isClosedEnrollment(status: string | null | undefined) {
  return closedEnrollmentStatuses.includes(status?.trim().toLowerCase() ?? "")
}

/** True while Stripe can still charge for the subscription. */
export async function isSubscriptionRunning(subscriptionId: string | null | undefined) {
  if (!subscriptionId) return false

  try {
    const subscription = await getStripe().subscriptions.retrieve(subscriptionId)
    return !isEndedSubscription(subscription.status)
  } catch (error) {
    if (isMissingResource(error)) return false
    throw error
  }
}

/**
 * Ends a subscription right away, with no refund, credit, or final invoice.
 * Safe to repeat. Callers decide first whether it may be canceled.
 */
export async function cancelSubscriptionNow(subscription: Pick<Stripe.Subscription, "id" | "status">) {
  if (isEndedSubscription(subscription.status)) return

  try {
    await getStripe().subscriptions.cancel(subscription.id, { invoice_now: false, prorate: false })
  } catch (error) {
    // Two requests may cancel the same subscription, or Stripe may succeed
    // before a connection fails.
    if (await isSubscriptionRunning(subscription.id)) throw error
  }
}

/** Every subscription Stripe can still charge, across these customers. */
export async function getRunningSubscriptions(customerIds: string[]) {
  const running: Stripe.Subscription[] = []

  for (const customerId of new Set(customerIds)) {
    try {
      for await (const subscription of getStripe().subscriptions.list({ customer: customerId, limit: 100 })) {
        if (!isEndedSubscription(subscription.status)) running.push(subscription)
      }
    } catch (error) {
      if (!isMissingResource(error)) throw error
    }
  }

  return running
}

/** Whether Stripe metadata names this class or cheer enrollment. */
export function isForEnrollment(
  metadata: Stripe.Metadata | null | undefined,
  kind: "class" | "cheer",
  enrollmentId: string | number
) {
  const id = kind === "cheer"
    ? metadata?.cheer_enrollment_id
    : metadata?.enrollment_kind === "cheer" ? null : metadata?.enrollment_id
  return id === String(enrollmentId)
}

/**
 * Closes unfinished Checkout pages for an enrollment so an old tab cannot
 * start a second subscription. Throws if a page cannot be closed, which
 * includes one the family has just paid on.
 */
export async function expireOpenCheckouts(
  customerId: string | null | undefined,
  kind: "class" | "cheer",
  enrollmentId: string | number
) {
  if (!customerId) return

  const stripe = getStripe()
  const open: string[] = []

  try {
    for await (const session of stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 100 })) {
      if (isForEnrollment(session.metadata, kind, enrollmentId)) open.push(session.id)
    }
  } catch (error) {
    if (isMissingResource(error)) return
    throw error
  }

  for (const sessionId of open) await stripe.checkout.sessions.expire(sessionId)
}
