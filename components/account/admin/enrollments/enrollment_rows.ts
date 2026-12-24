import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import { getBillingDateText } from "@/lib/account/customer-payments"
import {
  ENROLLED_STATUSES,
  getEnrollmentPaymentStatus,
  isCurrentParentEnrollment,
  type EnrollmentPaymentStatus,
} from "@/lib/account/parent-enrollments"
import type {
  CheerEnrollmentDisplayRecord,
  EnrollmentDisplayRecord,
} from "@/lib/account/types"
import { matchesSearchQuery } from "@/lib/search-text"

/**
 * A payment status as the Customers page words it, plus "still_billing" for a
 * closed enrollment whose subscription never ended. Null when no payment is
 * expected yet or any more.
 */
export type EnrollmentRowPayment = EnrollmentPaymentStatus | "still_billing" | null

/** One line of the enrollments page, the same shape for classes and cheer. */
export type EnrollmentRow = {
  enrollmentId: string
  athleteId: string | null
  athleteName: string
  parentId: string | null
  parentName: string
  parentPhone: string | null
  parentEmail: string | null
  /** The class or cheer team. */
  programId: string | null
  programName: string
  programType: string | null
  scheduleLabel: string | null
  status: string
  createdAt: string | null
  payment: EnrollmentRowPayment
  billingDate: string | null
  hasSubscription: boolean
  waitlisted: boolean
  /** The family still has to pick a class or practice time. */
  needsSchedule: boolean
  /** Null for classes, and until a cheer enrollment is approved. */
  contract: "signed" | "unsigned" | null
}

function normalizeStatus(status: string) {
  return status.trim().toLowerCase()
}

function isEnrolled(status: string) {
  return ENROLLED_STATUSES.some((enrolled) => enrolled === status)
}

function getRowPayment(
  status: string,
  paymentStatus: EnrollmentPaymentStatus,
  hasSubscription: boolean,
  subscriptionStatus: string | null
): EnrollmentRowPayment {
  if (!isCurrentParentEnrollment({ status })) {
    return hasSubscription && subscriptionStatus && !isEndedSubscription(subscriptionStatus)
      ? "still_billing"
      : null
  }

  return paymentStatus === "pending" ? null : paymentStatus
}

function getBillingFields(
  record: Pick<EnrollmentDisplayRecord, "subscriptionStatus" | "currentPeriodEnd" | "subscriptionEndsAt">,
  status: string,
  paymentStatus: EnrollmentPaymentStatus,
  hasSubscription: boolean
) {
  return {
    payment: getRowPayment(status, paymentStatus, hasSubscription, record.subscriptionStatus),
    billingDate: isCurrentParentEnrollment({ status })
      ? getBillingDateText({
          paymentStatus,
          subscriptionStatus: record.subscriptionStatus,
          currentPeriodEnd: record.currentPeriodEnd,
          subscriptionEndsAt: record.subscriptionEndsAt,
        })
      : null,
    hasSubscription,
  }
}

export function toClassEnrollmentRow(
  enrollment: EnrollmentDisplayRecord,
  { parentId, waived }: { parentId: string | null; waived: boolean }
): EnrollmentRow {
  const status = normalizeStatus(enrollment.status)
  const paymentStatus = getEnrollmentPaymentStatus(
    {
      status,
      payment_status: enrollment.paymentStatus,
      subscription_status: enrollment.subscriptionStatus,
      stripe_subscription_id: enrollment.stripeSubscriptionId,
    },
    "class",
    waived
  )

  return {
    enrollmentId: enrollment.enrollmentId,
    athleteId: enrollment.athleteId,
    athleteName: enrollment.athleteName,
    parentId,
    parentName: enrollment.parentName,
    parentPhone: enrollment.parentPhone,
    parentEmail: enrollment.parentEmail,
    programId: enrollment.classId,
    programName: enrollment.className,
    programType: enrollment.classType,
    scheduleLabel: enrollment.scheduleLabel,
    status,
    createdAt: enrollment.createdAt,
    waitlisted: status === "pending" && Boolean(enrollment.waitlistedAt),
    needsSchedule: enrollment.selectionRequired && isCurrentParentEnrollment({ status }),
    contract: null,
    ...getBillingFields(
      enrollment,
      status,
      paymentStatus,
      Boolean(enrollment.stripeSubscriptionId)
    ),
  }
}

export function toCheerEnrollmentRow(
  enrollment: CheerEnrollmentDisplayRecord
): EnrollmentRow {
  const status = normalizeStatus(enrollment.status)
  const paymentStatus = getEnrollmentPaymentStatus(
    {
      status,
      payment_status: enrollment.paymentStatus,
      subscription_status: enrollment.subscriptionStatus,
      tuition_subscription_id: enrollment.tuitionSubscriptionId,
      fee_subscription_id: enrollment.feeSubscriptionId,
    },
    "cheer"
  )

  return {
    enrollmentId: enrollment.enrollmentId,
    athleteId: enrollment.athleteId,
    athleteName: enrollment.athleteName,
    parentId: enrollment.parentId,
    parentName: enrollment.parentName,
    parentPhone: enrollment.parentPhone,
    parentEmail: enrollment.parentEmail,
    programId: enrollment.teamId,
    programName: enrollment.teamName,
    programType: null,
    scheduleLabel: enrollment.scheduleLabel,
    status,
    createdAt: enrollment.createdAt,
    waitlisted: false,
    needsSchedule: enrollment.selectionRequired && isCurrentParentEnrollment({ status }),
    contract: isEnrolled(status) ? (enrollment.contractSigned ? "signed" : "unsigned") : null,
    ...getBillingFields(
      enrollment,
      status,
      paymentStatus,
      Boolean(enrollment.tuitionSubscriptionId || enrollment.feeSubscriptionId)
    ),
  }
}

/** Matches names, contact details, the program, its schedule, and "#123". */
export function matchesRowSearch(row: EnrollmentRow, query: string) {
  const phoneDigits = row.parentPhone?.replace(/\D/g, "")
  const text = [
    `#${row.enrollmentId}`,
    row.athleteName,
    row.parentName,
    row.parentEmail,
    row.parentPhone,
    phoneDigits,
    row.programName,
    row.programType,
    row.scheduleLabel,
    row.status,
  ]
    .filter(Boolean)
    .join(" ")

  // "(812) 555-0100" and "812-555-0100" should both find 8125550100.
  const queryDigits = /^[\d\s()+.-]{7,}$/.test(query.trim())
    ? query.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "")
    : ""

  return matchesSearchQuery(text, query) || Boolean(queryDigits && phoneDigits?.includes(queryDigits))
}

/** Longest wait first, so nobody is passed over. */
export function sortByOldestRequest(rows: EnrollmentRow[]) {
  const requestedAt = (row: EnrollmentRow) => Date.parse(row.createdAt ?? "") || 0
  return [...rows].sort((first, second) => requestedAt(first) - requestedAt(second))
}
