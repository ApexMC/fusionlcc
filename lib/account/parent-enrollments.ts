import { isEndedSubscription } from "@/lib/account/customer-billing-types"

export type ParentEnrollmentPaymentRow = {
  status?: string | null
  payment_status?: string | null
  subscription_status?: string | null
  stripe_subscription_id?: string | null
  tuition_subscription_id?: string | null
  fee_subscription_id?: string | null
}

/** Most to least urgent. The family status is the most urgent enrollment status. */
export const ENROLLMENT_PAYMENT_STATUSES = [
  "payment_failed",
  "ready_to_pay",
  "not_started",
  "pending",
  "paid",
  "payment_not_required",
] as const

export type EnrollmentPaymentStatus = (typeof ENROLLMENT_PAYMENT_STATUSES)[number]
export type ParentPaymentStatus = EnrollmentPaymentStatus | "no_enrollments"

export const enrollmentPaymentStatusDetails: Record<
  ParentPaymentStatus,
  { label: string; description: string }
> = {
  payment_failed: {
    label: "Past due",
    description: "A charge failed or the subscription is past due.",
  },
  ready_to_pay: {
    label: "Awaiting checkout",
    description: "Approved, but the family has not started payment.",
  },
  not_started: {
    label: "Not billing",
    description: "Enrolled, but no active subscription is charging for it.",
  },
  pending: {
    label: "Pending approval",
    description: "Requested and waiting on an admin decision.",
  },
  paid: {
    label: "Paid",
    description: "The subscription is active and in good standing.",
  },
  payment_not_required: {
    label: "Waived",
    description: "Class tuition is covered by an active cheer enrollment.",
  },
  no_enrollments: {
    label: "No enrollments",
    description: "No current class or cheer enrollments.",
  },
}

/** Statuses where the family owes money or is enrolled without billing. */
export const UNPAID_ENROLLMENT_PAYMENT_STATUSES: readonly EnrollmentPaymentStatus[] = [
  "payment_failed",
  "ready_to_pay",
  "not_started",
]

export type ParentAthleteEnrollment = {
  enrollmentId: string
  scheduleId: string | null
  classId: string | null
  className: string
  classType: string | null
  scheduleLabel: string | null
  status: string
  paymentStatus: EnrollmentPaymentStatus
  subscriptionStatus: string | null
  currentPeriodEnd: string | null
  /** Set when the subscription ends instead of renewing. */
  subscriptionEndsAt?: string | null
}

export type ParentAthleteCheerEnrollment = {
  enrollmentId: string
  teamId: string | null
  teamName: string
  scheduleId: string | null
  scheduleLabel: string | null
  status: string
  paymentStatus: EnrollmentPaymentStatus
  subscriptionStatus: string | null
  currentPeriodEnd: string | null
  /** Set when both subscriptions end instead of renewing. */
  subscriptionEndsAt?: string | null
}

export type ParentAthleteSummary = {
  athleteId: string
  firstName: string | null
  lastName: string | null
  dob: string | null
  shirtSize: string | null
  enrollments: ParentAthleteEnrollment[]
  cheerEnrollments: ParentAthleteCheerEnrollment[]
}

/**
 * The family an authorized account belongs to. Athletes, enrollments, and
 * billing live on that family's primary parent, not on this person's record.
 */
export type LinkedFamily = { parentId: string; name: string }

function normalizeStatus(status: string | null | undefined) {
  return (status ?? "").trim().toLowerCase()
}

/**
 * Statuses that keep an athlete enrolled. "inactive" means the payment is
 * overdue: the athlete keeps their spot, their place on the roster, and their
 * calendar.
 */
export const ENROLLED_STATUSES = ["approved", "active", "inactive"] as const

/** Enrolled or waiting for approval, so a second request would be a duplicate. */
export const OPEN_ENROLLMENT_STATUSES = ["pending", ...ENROLLED_STATUSES] as const

export const CLASS_PAYMENT_WAIVER_CHEER_STATUSES = ["approved", "active"] as const

export function isClassPaymentWaiverCheerEnrollment(enrollment: ParentEnrollmentPaymentRow) {
  return CLASS_PAYMENT_WAIVER_CHEER_STATUSES.some(
    (status) => status === normalizeStatus(enrollment.status)
  )
}

/**
 * Whether a class costs the family nothing because cheer covers it. Class
 * billing only stops once the cheer enrollment is paid, so a class that Stripe
 * still charges for is never shown as free.
 */
export function isClassPaymentWaived(
  enrollment: Pick<ParentEnrollmentPaymentRow, "stripe_subscription_id" | "subscription_status">,
  hasCheerEnrollment: boolean
) {
  const isBilled = Boolean(enrollment.stripe_subscription_id) &&
    !isEndedSubscription(normalizeStatus(enrollment.subscription_status))
  return hasCheerEnrollment && !isBilled
}

export function isCurrentParentEnrollment(enrollment: ParentEnrollmentPaymentRow) {
  return !["denied", "canceled", "cancelled"].includes(normalizeStatus(enrollment.status))
}

const failedBillingStatuses = ["payment_failed", "past_due", "unpaid", "incomplete"]
const activeSubscriptionStatuses = ["active", "trialing"]

export function getEnrollmentPaymentStatus(
  enrollment: ParentEnrollmentPaymentRow,
  kind: "class" | "cheer",
  hasCheerEnrollment = false
): EnrollmentPaymentStatus {
  if (kind === "class" && isClassPaymentWaived(enrollment, hasCheerEnrollment)) {
    return "payment_not_required"
  }

  const paymentStatus = normalizeStatus(enrollment.payment_status)
  const subscriptionStatus = normalizeStatus(enrollment.subscription_status)

  if ([paymentStatus, subscriptionStatus].some((status) => failedBillingStatuses.includes(status))) {
    return "payment_failed"
  }

  const hasSubscriptions = kind === "cheer"
    ? Boolean(enrollment.tuition_subscription_id && enrollment.fee_subscription_id)
    : Boolean(enrollment.stripe_subscription_id)

  if (normalizeStatus(enrollment.status) === "approved" && !hasSubscriptions) {
    return "ready_to_pay"
  }

  // A paid last invoice does not make a paused or expired subscription current,
  // so the subscription status wins whenever Stripe has reported one.
  if (subscriptionStatus
    ? activeSubscriptionStatuses.includes(subscriptionStatus)
    : paymentStatus === "paid") {
    return "paid"
  }

  return normalizeStatus(enrollment.status) === "pending" ? "pending" : "not_started"
}

export function getParentPaymentStatus(
  statuses: readonly EnrollmentPaymentStatus[]
): ParentPaymentStatus {
  return ENROLLMENT_PAYMENT_STATUSES.find((status) => statuses.includes(status)) ?? "no_enrollments"
}
