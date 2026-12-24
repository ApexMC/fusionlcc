import "server-only"

import type Stripe from "stripe"

import { getCombinedSubscriptionStatus, updateCheerEnrollmentFromSubscription } from "@/lib/account/cheer-payments"
import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import { getAdminCheerEnrollments } from "@/lib/account/data/admin"
import { fetchEnrollments } from "@/lib/account/data/fetchers"
import { firstRelation, toDisplayEnrollment, toId } from "@/lib/account/data/shared"
import { isClassPaymentWaiverCheerEnrollment, isCurrentParentEnrollment } from "@/lib/account/parent-enrollments"
import {
  cancelClassSubscriptionsForAthlete,
  endClassPaymentWaiver,
  hasClassPaymentWaiver,
  updateEnrollmentFromSubscription,
} from "@/lib/account/payments"
import { fetchScheduledEnds, getEnrollmentScheduledEnd } from "@/lib/account/scheduled-end"
import { isSubscriptionRunning } from "@/lib/account/subscription-state"
import { listRunningSubscriptions, retrieveSubscription } from "@/lib/account/unlinked-subscriptions"
import { organizationTimeZone } from "@/lib/date_keys"
import { createAdminClient } from "@/lib/supabase/admin"

/*
 * Stripe tells the site about every billing change once. If that message is
 * missed, the enrollment stays wrong: a family that canceled keeps their spot,
 * or a class stays free after cheer ends. This finds those enrollments and
 * applies what the missed message would have.
 */

export type OutdatedEnrollment = {
  kind: "class" | "cheer"
  enrollmentId: string
  athleteName: string
  programName: string
  parentId: string | null
  parentName: string
  status: string
  /** How the site and Stripe disagree, for staff. */
  difference: string
  /** What updating does. Null when staff have to sort it out by hand. */
  outcome: string | null
  /** Updating cancels the enrollment, which gives up the athlete's spot. */
  closes: boolean
}

type Finding = Pick<OutdatedEnrollment, "difference" | "outcome" | "closes">

type SavedBilling = {
  status: string
  subscriptionStatus: string | null
  paymentStatus: string | null
}

const billingDetailsOutcome = "Saves the current billing details."

function formatDate(value: string | number) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value))
}

const words = (status: string | null) => (status ?? "not started").replaceAll("_", " ")

const sameMoment = (first: string | null, second: string | null) =>
  first === second || (first !== null && second !== null && Date.parse(first) === Date.parse(second))

/** `savedEnd` is undefined when the database cannot store scheduled ends yet. */
function compare(
  saved: SavedBilling,
  subscriptions: Stripe.Subscription[],
  stripeStatus: string,
  savedEnd: string | null | undefined
): Finding | null {
  const isOpen = isCurrentParentEnrollment({ status: saved.status })

  if (saved.subscriptionStatus !== stripeStatus) {
    if (!isEndedSubscription(stripeStatus)) {
      return {
        difference: `Stripe says ${words(stripeStatus)}, but the site says ${words(saved.subscriptionStatus)}.`,
        outcome: isOpen ? "Sets the enrollment and its payment to match." : billingDetailsOutcome,
        closes: false,
      }
    }

    const endedAt = Math.max(...subscriptions.map((subscription) => subscription.ended_at ?? 0))
    return {
      difference: `Stripe ended this billing${endedAt ? ` on ${formatDate(endedAt * 1000)}` : ""}, but the site still shows it as ${words(saved.subscriptionStatus)}.`,
      outcome: isOpen ? "Cancels the enrollment, since nothing pays for it any more." : billingDetailsOutcome,
      closes: isOpen,
    }
  }

  if (saved.paymentStatus === "payment_failed" && ["active", "trialing"].includes(stripeStatus)) {
    return { difference: "The site shows a failed payment that has since been settled.", outcome: "Clears the past-due notice.", closes: false }
  }

  const stripeEnd = getEnrollmentScheduledEnd(subscriptions)
  if (savedEnd !== undefined && !isEndedSubscription(stripeStatus) && !sameMoment(savedEnd, stripeEnd)) {
    return {
      difference: stripeEnd
        ? `This billing was canceled and ends on ${formatDate(stripeEnd)}.`
        : "The site shows an end date, but this billing renews.",
      outcome: stripeEnd ? "Shows the end date to staff. The enrollment stays active until then." : "Removes the end date.",
      closes: false,
    }
  }

  return null
}

/** Every enrollment whose saved billing does not match Stripe. Not cached. */
export async function getOutdatedEnrollments(): Promise<OutdatedEnrollment[]> {
  // Read the database after Stripe, so a change that lands in between is
  // already saved instead of looking outdated.
  const running = new Map((await listRunningSubscriptions()).map((subscription) => [subscription.id, subscription]))
  const [classRows, cheerEnrollments, classEnds, cheerEnds] = await Promise.all([
    fetchEnrollments(),
    getAdminCheerEnrollments(),
    fetchScheduledEnds("class"),
    fetchScheduledEnds("cheer"),
  ])
  const coveredAthleteIds = new Set(
    cheerEnrollments.filter(isClassPaymentWaiverCheerEnrollment).map((enrollment) => enrollment.athleteId)
  )
  const outdated: OutdatedEnrollment[] = []

  /** Null when Stripe has no record of one of them. */
  const findSubscriptions = async (ids: string[]) => {
    const found = await Promise.all(ids.map((id) => running.get(id) ?? retrieveSubscription(id)))
    return found.every((subscription) => subscription !== null) ? found : null
  }
  const findSavedEnd = (ends: Map<string, string> | null, enrollmentId: string) =>
    ends ? ends.get(enrollmentId) ?? null : undefined
  /** Already saved as ended, and Stripe agrees. */
  const isSettled = (status: string | null, ids: string[]) =>
    isEndedSubscription(status ?? "") && !ids.some((id) => running.has(id))
  const missing: Finding = {
    difference: "Stripe has no record of the saved subscription.",
    outcome: null,
    closes: false,
  }

  for (const row of classRows) {
    const enrollment = toDisplayEnrollment(row)
    const { stripeSubscriptionId: subscriptionId, athleteId } = enrollment
    const covered = coveredAthleteIds.has(athleteId)
    let finding: Finding | null = null

    if (enrollment.paymentStatus === "payment_not_required") {
      if (subscriptionId && running.has(subscriptionId)) {
        finding = covered
          ? { difference: "Cheer covers this class, but Stripe still charges for it.", outcome: "Cancels the class subscription.", closes: false }
          : { difference: "The site shows this class as free, but Stripe charges for it and cheer no longer covers it.", outcome: "Shows the class as paid.", closes: false }
      } else if (!covered && !subscriptionId && enrollment.status === "active") {
        finding = {
          difference: "This class is still free, but cheer no longer covers it.",
          outcome: "Sets the enrollment to Approved and asks the family to pay.",
          closes: false,
        }
      }
    } else if (subscriptionId && !isSettled(enrollment.subscriptionStatus, [subscriptionId])) {
      const subscriptions = await findSubscriptions([subscriptionId])
      finding = subscriptions
        ? compare(enrollment, subscriptions, subscriptions[0].status, findSavedEnd(classEnds, enrollment.enrollmentId))
        : missing
    }

    if (finding) {
      outdated.push({
        kind: "class",
        enrollmentId: enrollment.enrollmentId,
        athleteName: enrollment.athleteName,
        programName: enrollment.className,
        parentId: toId(firstRelation(row.Athletes)?.parent_id),
        parentName: enrollment.parentName,
        status: enrollment.status,
        ...finding,
      })
    }
  }

  for (const enrollment of cheerEnrollments) {
    const { tuitionSubscriptionId, feeSubscriptionId } = enrollment
    // One half alone is an unfinished pair, listed under unlinked subscriptions.
    if (!tuitionSubscriptionId || !feeSubscriptionId) continue
    const ids = [tuitionSubscriptionId, feeSubscriptionId]
    if (isSettled(enrollment.subscriptionStatus, ids)) continue

    const subscriptions = await findSubscriptions(ids)
    const finding = subscriptions
      ? compare(
          enrollment,
          subscriptions,
          getCombinedSubscriptionStatus(subscriptions[0], subscriptions[1]),
          findSavedEnd(cheerEnds, enrollment.enrollmentId)
        )
      : missing

    if (finding) {
      outdated.push({
        kind: "cheer",
        enrollmentId: enrollment.enrollmentId,
        athleteName: enrollment.athleteName,
        programName: enrollment.teamName,
        parentId: enrollment.parentId,
        parentName: enrollment.parentName,
        status: enrollment.status,
        ...finding,
      })
    }
  }

  return outdated
}

export type UpdateFromStripeResult = { ok: false; message: string } | { ok: true; status: string }

const notInStripe: UpdateFromStripeResult = {
  ok: false,
  message: "Stripe has no record of this subscription, so nothing was changed. Check this family's billing in Stripe.",
}

async function readEnrollment(table: "Enrollments" | "CheerEnrollments", columns: string, enrollmentId: string) {
  const { data, error } = await createAdminClient()
    .from(table)
    .select(columns)
    .eq("enrollment_id", enrollmentId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return data as unknown as Record<string, string | null> | null
}

/** Applies Stripe's current state to one enrollment, as its webhook would. Safe to repeat. */
export async function updateEnrollmentFromStripe(
  kind: "class" | "cheer",
  enrollmentId: string
): Promise<UpdateFromStripeResult> {
  const table = kind === "class" ? "Enrollments" : "CheerEnrollments"
  const enrollment = await readEnrollment(
    table,
    kind === "class"
      ? "athlete_id,payment_status,stripe_subscription_id"
      : "tuition_subscription_id,fee_subscription_id",
    enrollmentId
  )

  if (!enrollment) return { ok: false, message: "This enrollment was not found." }

  if (kind === "cheer") {
    if (!enrollment.tuition_subscription_id || !enrollment.fee_subscription_id) {
      return { ok: false, message: "This cheer enrollment does not have both subscriptions saved." }
    }

    const [tuition, fee] = await Promise.all([
      retrieveSubscription(enrollment.tuition_subscription_id),
      retrieveSubscription(enrollment.fee_subscription_id),
    ])
    if (!tuition || !fee) return notInStripe
    await updateCheerEnrollmentFromSubscription({ enrollmentId, subscription: tuition })
  } else {
    const subscriptionId = enrollment.stripe_subscription_id
    const isWaived = enrollment.payment_status === "payment_not_required"

    if (isWaived && (await hasClassPaymentWaiver(enrollment.athlete_id!))) {
      await cancelClassSubscriptionsForAthlete(enrollment.athlete_id!)
    } else if (isWaived && !(await isSubscriptionRunning(subscriptionId))) {
      await endClassPaymentWaiver(enrollment.athlete_id!)
    } else {
      const subscription = subscriptionId ? await retrieveSubscription(subscriptionId) : null
      if (!subscription) return notInStripe
      await updateEnrollmentFromSubscription({ enrollmentId, subscription })
    }
  }

  const updated = await readEnrollment(table, "status", enrollmentId)
  return { ok: true, status: updated?.status ?? "unknown" }
}
