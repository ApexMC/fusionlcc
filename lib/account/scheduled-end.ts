import "server-only"

import type Stripe from "stripe"

import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import { isMissingSchemaError } from "@/lib/account/schema-errors"
import { getPeriodDate } from "@/lib/stripe/server"
import { createAdminClient } from "@/lib/supabase/admin"

/*
 * When a subscription is set to end instead of renewing. Families schedule
 * this from their billing page, and staff need to see it before it happens.
 *
 * The column is read and written apart from the other billing fields, so a
 * database without it still saves and loads everything else.
 */

const tables = { class: "Enrollments", cheer: "CheerEnrollments" } as const

type EnrollmentKind = keyof typeof tables

/** The date one subscription ends, or null when it renews. */
export function getScheduledEnd(subscription: Stripe.Subscription) {
  return getPeriodDate(
    subscription.cancel_at ??
      (subscription.cancel_at_period_end ? subscription.items.data[0]?.current_period_end : null)
  )
}

/**
 * The date an enrollment's last subscription ends. Null while any of them
 * renews, and once all of them have ended.
 */
export function getEnrollmentScheduledEnd(subscriptions: Stripe.Subscription[]) {
  const ends = subscriptions
    .filter((subscription) => !isEndedSubscription(subscription.status))
    .map(getScheduledEnd)

  return ends.length && ends.every((end) => end !== null) ? (ends.sort().at(-1) as string) : null
}

/** Pass every subscription of the enrollment: one for a class, tuition then the fee for cheer. */
export async function saveScheduledEnd({
  kind,
  enrollmentId,
  subscriptions,
}: {
  kind: EnrollmentKind
  enrollmentId: string | number
  subscriptions: Stripe.Subscription[]
}) {
  const update = createAdminClient()
    .from(tables[kind])
    .update({ subscription_ends_at: getEnrollmentScheduledEnd(subscriptions) })
    .eq("enrollment_id", enrollmentId)
  // Never describe a subscription the enrollment has moved on from.
  const { error } = await (kind === "class"
    ? update.eq("stripe_subscription_id", subscriptions[0].id)
    : update.eq("tuition_subscription_id", subscriptions[0].id).eq("fee_subscription_id", subscriptions[1].id))

  if (error && !isMissingSchemaError(error)) {
    throw new Error(error.message)
  }
}

/**
 * Scheduled ends of running subscriptions, by enrollment id. Null when the
 * database does not have the column yet.
 */
export async function fetchScheduledEnds(kind: EnrollmentKind) {
  const { data, error } = await createAdminClient()
    .from(tables[kind])
    .select("enrollment_id,subscription_ends_at")
    .not("subscription_ends_at", "is", null)
    .not("subscription_status", "in", "(canceled,incomplete_expired)")
    .order("enrollment_id", { ascending: true })
    .limit(1000)

  if (error) {
    if (isMissingSchemaError(error)) return null
    throw new Error(error.message)
  }

  return new Map(
    ((data ?? []) as { enrollment_id: string | number; subscription_ends_at: string }[]).map((row) => [
      String(row.enrollment_id),
      row.subscription_ends_at,
    ])
  )
}

export function applyScheduledEnds<T extends { enrollmentId: string; subscriptionEndsAt?: string | null }>(
  enrollments: T[],
  scheduledEnds: Map<string, string> | null
): T[] {
  if (!scheduledEnds?.size) return enrollments
  return enrollments.map((enrollment) => {
    const subscriptionEndsAt = scheduledEnds.get(enrollment.enrollmentId)
    return subscriptionEndsAt ? { ...enrollment, subscriptionEndsAt } : enrollment
  })
}
