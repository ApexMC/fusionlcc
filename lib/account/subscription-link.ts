import { ENROLLED_STATUSES } from "@/lib/account/parent-enrollments"

/*
 * The rules for attaching a Stripe subscription that staff created in the
 * Stripe Dashboard to an enrollment. The billing page uses them to offer only
 * enrollments that fit, and the server action checks them again on fresh data.
 */

export type SubscriptionLinkKind = "class" | "cheer"

/** Which enrollment column holds the subscription. */
export type SubscriptionLinkRole = "class" | "tuition" | "fee"

export type LinkableSubscription = {
  subscriptionId: string
  customerId: string
  priceIds: string[]
  /** True when a price is some cheer team's tuition or fee price. */
  hasCheerPrice: boolean
  /** The enrollment and role written on the subscription in Stripe, if any. */
  namedEnrollment: { kind: SubscriptionLinkKind; enrollmentId: string } | null
  namedRole: "tuition" | "fee" | null
  /** The family this Stripe customer already bills. */
  family: { parentId: string; name: string } | null
}

export type LinkableEnrollment = {
  enrollmentId: string
  athleteName: string
  /** Class or team name. */
  programName: string
  status: string
  customerId: string | null
  parentId: string | null
  parentName: string
  parentEmail: string | null
  parentCustomerId: string | null
} & (
  | {
      kind: "class"
      priceId: string | null
      subscriptionId: string | null
      paymentStatus: string | null
    }
  | {
      kind: "cheer"
      tuitionPriceId: string | null
      feePriceId: string | null
      tuitionSubscriptionId: string | null
      feeSubscriptionId: string | null
    }
)

export type SubscriptionLinkCheck =
  | {
      ok: true
      role: SubscriptionLinkRole
      /** False when a cheer enrollment still needs its other subscription. */
      complete: boolean
      /** Something unusual staff should look at before linking. */
      note: string | null
    }
  | { ok: false; message: string }

export const subscriptionLinkRoleLabels: Record<SubscriptionLinkRole, string> = {
  class: "class subscription",
  tuition: "cheer tuition",
  fee: "cheer fee",
}

function refuse(message: string): SubscriptionLinkCheck {
  return { ok: false, message }
}

/** Tuition or fee, decided only by the team's Stripe prices. */
function getCheerRole(
  priceIds: string[],
  enrollment: LinkableEnrollment & { kind: "cheer" }
): { role: "tuition" | "fee" } | { message: string } {
  const tuitionPriceId = enrollment.tuitionPriceId?.trim()
  const feePriceId = enrollment.feePriceId?.trim()

  if (tuitionPriceId && tuitionPriceId === feePriceId) {
    return {
      message: `${enrollment.programName} uses the same Stripe price for tuition and the cheer fee, so the site cannot tell them apart. Fix the team's prices first.`,
    }
  }

  const isTuition = Boolean(tuitionPriceId && priceIds.includes(tuitionPriceId))
  const isFee = Boolean(feePriceId && priceIds.includes(feePriceId))

  if (isTuition && isFee) {
    return {
      message:
        "This subscription bills tuition and the cheer fee together. The site needs a separate subscription for each, so split it in Stripe first.",
    }
  }

  if (!isTuition && !isFee) {
    return {
      message: `This subscription's price is not the tuition or fee price set for ${enrollment.programName}.`,
    }
  }

  return { role: isTuition ? "tuition" : "fee" }
}

export function checkSubscriptionLink(
  subscription: LinkableSubscription,
  enrollment: LinkableEnrollment
): SubscriptionLinkCheck {
  // The next Stripe event activates a linked enrollment, which must not skip
  // approval or reopen one that staff closed.
  if (!ENROLLED_STATUSES.some((status) => status === enrollment.status.trim().toLowerCase())) {
    return refuse(
      `This enrollment is ${enrollment.status}. Approve it before linking a subscription.`
    )
  }

  const named = subscription.namedEnrollment
  if (named && (named.kind !== enrollment.kind || named.enrollmentId !== enrollment.enrollmentId)) {
    return refuse(
      `Stripe says this subscription is for ${named.kind} enrollment #${named.enrollmentId}. Link it there, or correct its metadata in Stripe.`
    )
  }

  if (enrollment.customerId && enrollment.customerId !== subscription.customerId) {
    return refuse(
      `This enrollment already bills Stripe customer ${enrollment.customerId}, but the subscription belongs to ${subscription.customerId}.`
    )
  }

  // Families see every card and invoice of a customer on their enrollments.
  const familyHasCustomer = [enrollment.customerId, enrollment.parentCustomerId].includes(subscription.customerId)
  if (subscription.family && subscription.family.parentId !== enrollment.parentId && !familyHasCustomer) {
    return refuse(
      `This Stripe customer already bills ${subscription.family.name}. Linking it here would show their cards and invoices to ${enrollment.parentName}.`
    )
  }

  if (enrollment.kind === "class") {
    if (subscription.hasCheerPrice) {
      return refuse("This subscription is for cheer. Choose a cheer enrollment.")
    }

    if (enrollment.subscriptionId) {
      return refuse(
        "This class enrollment already has a subscription saved. If that one has ended, set the enrollment to Approved again to clear it."
      )
    }

    // The webhook cancels any subscription on a class that cheer covers.
    if (enrollment.paymentStatus === "payment_not_required") {
      return refuse(
        "Cheer covers this class, so the site would cancel the subscription. Cancel it in Stripe instead."
      )
    }

    const priceId = enrollment.priceId?.trim()
    const note = !priceId
      ? `${enrollment.programName} has no Stripe price set, so the site cannot check that this subscription is for it.`
      : subscription.priceIds.includes(priceId)
        ? null
        : `This subscription's price is not the one set for ${enrollment.programName}.`
    return { ok: true, role: "class", complete: true, note }
  }

  const result = getCheerRole(subscription.priceIds, enrollment)
  if ("message" in result) return refuse(result.message)

  const { role } = result
  // The webhook trusts the role written in Stripe over the saved column.
  if (subscription.namedRole && subscription.namedRole !== role) {
    return refuse(
      `Stripe marks this subscription as the ${subscriptionLinkRoleLabels[subscription.namedRole]}, but its price is the ${subscriptionLinkRoleLabels[role]}. Correct it in Stripe first.`
    )
  }

  const saved = role === "tuition" ? enrollment.tuitionSubscriptionId : enrollment.feeSubscriptionId
  const other = role === "tuition" ? enrollment.feeSubscriptionId : enrollment.tuitionSubscriptionId

  if (saved) {
    return refuse(
      `This cheer enrollment already has a ${role} subscription saved. If all of its subscriptions have ended, set the enrollment to Approved again to clear them.`
    )
  }

  return { ok: true, role, complete: Boolean(other), note: null }
}

/** Whether this enrollment looks like the one the customer is paying for. */
export function isLikelyLink(
  subscription: LinkableSubscription & { customerEmail: string | null },
  enrollment: LinkableEnrollment
) {
  const named = subscription.namedEnrollment
  if (named) return named.kind === enrollment.kind && named.enrollmentId === enrollment.enrollmentId
  if (enrollment.customerId === subscription.customerId) return true
  if (subscription.family) return subscription.family.parentId === enrollment.parentId

  const email = subscription.customerEmail?.trim().toLowerCase()
  return Boolean(email && email === enrollment.parentEmail?.trim().toLowerCase())
}
