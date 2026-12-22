import type { ParentAthleteEnrollment } from "@/lib/account/types"

export type AttentionTone = "warning" | "danger" | "info"

export type AttentionItem = {
  id: string
  tone: AttentionTone
  title: string
  detail: string
  href: string
  actionLabel: string
  /** Set when the action opens Stripe Checkout. `href` is for families who cannot pay. */
  checkoutPath?: string
}

const enrollmentsHref = "/account/family#enrollments"

const closedStatuses = new Set(["denied", "canceled", "cancelled", "withdrawn"])

function isOpen(status: string) {
  return !closedStatuses.has(status.trim().toLowerCase())
}

function hasSubscription(status: string | null) {
  return ["active", "trialing", "past_due", "unpaid", "incomplete"].includes(status?.trim().toLowerCase() ?? "")
}

/**
 * Enrollment tasks a family can act on now, most urgent first.
 * `previouslySigned` holds the cheer enrollments that signed an earlier
 * version of the contract.
 */
export function buildEnrollmentAttentionItems(
  athletes: ParentAthleteEnrollment[],
  previouslySigned: ReadonlySet<string> = new Set()
): AttentionItem[] {
  const items: AttentionItem[] = []

  for (const athlete of athletes) {
    for (const enrollment of athlete.enrollments) {
      const status = enrollment.status.trim().toLowerCase()
      if (enrollment.selectionRequired && isOpen(status)) {
        items.push({
          id: `slot:${enrollment.enrollmentId}`,
          tone: "warning",
          title: `Pick a class time for ${athlete.athleteName}`,
          detail: `${enrollment.className} needs a schedule slot before it can continue.`,
          href: enrollmentsHref,
          actionLabel: "Choose a time",
        })
        continue
      }
      if (
        status === "approved" &&
        enrollment.paymentStatus !== "payment_not_required" &&
        !hasSubscription(enrollment.subscriptionStatus) &&
        !enrollment.stripeSubscriptionId
      ) {
        items.push({
          id: `pay:${enrollment.enrollmentId}`,
          tone: "warning",
          title: `Complete payment for ${athlete.athleteName}`,
          detail: `${enrollment.className} was approved and is waiting for checkout.`,
          href: enrollmentsHref,
          checkoutPath: `/api/enrollments/${enrollment.enrollmentId}/checkout`,
          actionLabel: "Pay now",
        })
      }
    }

    for (const enrollment of athlete.cheerEnrollments) {
      const status = enrollment.status.trim().toLowerCase()
      if (enrollment.selectionRequired && isOpen(status)) {
        items.push({
          id: `cheer-slot:${enrollment.enrollmentId}`,
          tone: "warning",
          title: `Pick a practice time for ${athlete.athleteName}`,
          detail: `${enrollment.teamName} needs a practice schedule before it can continue.`,
          href: enrollmentsHref,
          actionLabel: "Choose a time",
        })
        continue
      }
      if (status !== "approved" && status !== "active") continue
      if (!enrollment.contractSigned) {
        const updated = previouslySigned.has(enrollment.enrollmentId)
        items.push({
          id: `contract:${enrollment.enrollmentId}`,
          tone: "warning",
          title: updated
            ? `Sign the updated cheer contract for ${athlete.athleteName}`
            : `Sign the cheer contract for ${athlete.athleteName}`,
          detail: updated
            ? `The contract changed since you signed it for ${enrollment.teamName}. Review and sign the new version.`
            : status === "approved"
              ? `${enrollment.teamName} was approved. Review and sign the contract to continue.`
              : `${enrollment.teamName} still needs a signed contract. Review and sign it.`,
          href: `/account/family?contract=${encodeURIComponent(enrollment.enrollmentId)}#enrollments`,
          actionLabel: "Review contract",
        })
      } else if (status === "approved" && !enrollment.tuitionSubscriptionId && !enrollment.feeSubscriptionId && !hasSubscription(enrollment.subscriptionStatus)) {
        items.push({
          id: `cheer-pay:${enrollment.enrollmentId}`,
          tone: "warning",
          title: `Complete cheer payment for ${athlete.athleteName}`,
          detail: `${enrollment.teamName} tuition and fees are ready for checkout.`,
          href: enrollmentsHref,
          checkoutPath: `/api/cheer-enrollments/${enrollment.enrollmentId}/checkout`,
          actionLabel: "Pay now",
        })
      }
    }
  }

  return items
}
