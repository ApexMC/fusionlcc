import "server-only"

import { getDateKeyInTimeZone, shiftDateKey } from "@/lib/date_keys"
import { getEnrollmentPaymentStatus, isClassPaymentWaiverCheerEnrollment } from "@/lib/account/parent-enrollments"
import { buildRecurringRevenueMetric } from "@/lib/account/reporting"
import type { AdminDashboardMetrics, CheerBillingRecord, CheerEnrollmentDisplayRecord, ClassBillingRecord, ChartDatum, EnrollmentDisplayRecord, OperationsActionItem, ParentRecord, ProgramEnrollmentDatum, TrendDatum } from "@/lib/account/types"
import { getOrganizationDateKey } from "@/lib/account/data/builders"

export type EnrollmentStatusRecord = {
  status: string
}

export function buildStatusBreakdown(enrollments: EnrollmentStatusRecord[]) {
  const statusOrder = ["pending", "approved", "active", "inactive", "denied", "canceled"]
  const statusColors: Record<string, string> = {
    pending: "#f59e0b",
    approved: "#7c3aed",
    active: "#16a34a",
    inactive: "#ea580c",
    denied: "#dc2626",
    canceled: "#64748b",
  }
  const counts = new Map<string, number>()

  enrollments.forEach((enrollment) => {
    const status = enrollment.status.toLowerCase()
    counts.set(status, (counts.get(status) ?? 0) + 1)
  })

  return Array.from(counts.entries())
    .sort(
      ([left], [right]) =>
        (statusOrder.indexOf(left) === -1
          ? statusOrder.length
          : statusOrder.indexOf(left)) -
        (statusOrder.indexOf(right) === -1
          ? statusOrder.length
          : statusOrder.indexOf(right))
    )
    .map<ChartDatum>(([status, value]) => ({
      name: status,
      label: status
        .replace(/_/g, " ")
        .replace(/\b\w/g, (character) => character.toUpperCase()),
      value,
      fill: statusColors[status] ?? "#0891b2",
    }))
}

export function buildEnrollmentTrend(
  enrollments: EnrollmentDisplayRecord[],
  cheerEnrollments: CheerEnrollmentDisplayRecord[]
) {
  const dailyCounts = new Map<
    string,
    Pick<TrendDatum, "classes" | "cheer">
  >()
  // Bucket by the gym's calendar day. UTC days would move evening requests
  // to the next day and roll "today" over in the late afternoon.
  const todayDateKey = getDateKeyInTimeZone()

  for (let index = 89; index >= 0; index -= 1) {
    dailyCounts.set(shiftDateKey(todayDateKey, -index), {
      classes: 0,
      cheer: 0,
    })
  }

  const addEnrollment = (
    enrollment: Pick<EnrollmentDisplayRecord, "createdAt">,
    series: "classes" | "cheer"
  ) => {
    const key = getOrganizationDateKey(enrollment.createdAt)
    const current = key ? dailyCounts.get(key) : undefined

    if (current) {
      dailyCounts.set(key, {
        ...current,
        [series]: current[series] + 1,
      })
    }
  }

  enrollments.forEach((enrollment) => addEnrollment(enrollment, "classes"))
  cheerEnrollments.forEach((enrollment) =>
    addEnrollment(enrollment, "cheer")
  )

  return Array.from(dailyCounts.entries()).map<TrendDatum>(
    ([date, counts]) => ({
      date,
      ...counts,
    })
  )
}

export function buildProgramBreakdown(
  enrollments: EnrollmentDisplayRecord[],
  cheerEnrollments: CheerEnrollmentDisplayRecord[]
) {
  const counts = new Map<string, ProgramEnrollmentDatum>()

  const addEnrollment = (
    key: string,
    program: string,
    programType: ProgramEnrollmentDatum["programType"],
    statusValue: string
  ) => {
    const normalized = statusValue.toLowerCase()
    // An athlete whose payment is overdue ("inactive") is still enrolled.
    const status = normalized === "inactive" ? "active" : normalized
    if (!["active", "approved", "pending"].includes(status)) {
      return
    }

    const current = counts.get(key) ?? {
      program,
      programType,
      pending: 0,
      approved: 0,
      active: 0,
    }

    current[status as "pending" | "approved" | "active"] += 1

    counts.set(key, current)
  }

  enrollments.forEach((enrollment) =>
    addEnrollment(
      `class:${enrollment.classId ?? enrollment.className}`,
      enrollment.className,
      "Class",
      enrollment.status
    )
  )
  cheerEnrollments.forEach((enrollment) =>
    addEnrollment(
      `cheer:${enrollment.teamId ?? enrollment.teamName}`,
      enrollment.teamName,
      "Cheer",
      enrollment.status
    )
  )

  return Array.from(counts.values())
    .sort(
      (left, right) =>
        right.active +
        right.approved +
        right.pending -
        (left.active + left.approved + left.pending) ||
        left.program.localeCompare(right.program)
    )
    .slice(0, 8)
}

export const STRIPE_PROCESSING_RATE = 0.029
export const STRIPE_PROCESSING_FIXED_FEE_CENTS = 30
export const STRIPE_SUBSCRIPTION_RATE = 0.007
export const PLATFORM_FEE_RATE = 0.015

export function deductEstimatedRecurringRevenueFees(
  grossCents: number,
  monthlyChargeCount: number
) {
  const stripeProcessingFeeCents =
    Math.round(grossCents * STRIPE_PROCESSING_RATE) +
    monthlyChargeCount * STRIPE_PROCESSING_FIXED_FEE_CENTS
  const stripeSubscriptionFeeCents = Math.round(
    grossCents * STRIPE_SUBSCRIPTION_RATE
  )
  const platformFeeCents = Math.round(grossCents * PLATFORM_FEE_RATE)

  return Math.max(
    0,
    grossCents -
      stripeProcessingFeeCents -
      stripeSubscriptionFeeCents -
      platformFeeCents
  )
}

export function buildMetrics(
  parents: ParentRecord[],
  enrollments: EnrollmentDisplayRecord[],
  mrrCents: number | null
) {
  const statusCount = (statuses: string[]) =>
    enrollments.filter((enrollment) =>
      statuses.includes(enrollment.status.toLowerCase())
    ).length
  return {
    parentAccounts: {
      label: "Parent accounts",
      value: String(parents.length),
      detail: "Total parent records",
    },
    approvedActive: {
      label: "Approved / active",
      value: String(statusCount(["approved", "active"])),
      detail: "Ready for payment or currently active",
    },
    deniedCanceled: {
      label: "Denied / canceled",
      value: String(statusCount(["denied", "canceled"])),
      detail: "Not moving forward",
    },
    monthlyRecurringRevenue: buildRecurringRevenueMetric(mrrCents),
  } satisfies AdminDashboardMetrics
}

export function buildReviewQueueAction(enrollments: EnrollmentStatusRecord[]) {
  const pending = enrollments.filter(
    (enrollment) => enrollment.status.toLowerCase() === "pending"
  ).length

  return {
    label: "Review queue",
    value: String(pending),
    detail: pending
      ? "Enrollment requests need a decision"
      : "No requests waiting",
    tone: pending ? "warning" : "success",
  } satisfies OperationsActionItem
}

// Matches the customer list: class tuition is waived for athletes on a cheer
// team, and approved cheer enrollments also wait on checkout.
export function countEnrollmentsReadyToPay(
  enrollments: EnrollmentDisplayRecord[],
  cheerEnrollments: CheerEnrollmentDisplayRecord[]
) {
  const classPaymentWaivedAthleteIds = new Set(
    cheerEnrollments
      .filter(isClassPaymentWaiverCheerEnrollment)
      .flatMap((enrollment) => (enrollment.athleteId ? [enrollment.athleteId] : []))
  )
  const paymentStatuses = [
    ...enrollments.map((enrollment) =>
      getEnrollmentPaymentStatus(
        {
          status: enrollment.status,
          payment_status: enrollment.paymentStatus,
          subscription_status: enrollment.subscriptionStatus,
          stripe_subscription_id: enrollment.stripeSubscriptionId,
        },
        "class",
        Boolean(
          enrollment.athleteId &&
            classPaymentWaivedAthleteIds.has(enrollment.athleteId)
        )
      )
    ),
    ...cheerEnrollments.map((enrollment) =>
      getEnrollmentPaymentStatus(
        {
          status: enrollment.status,
          payment_status: enrollment.paymentStatus,
          subscription_status: enrollment.subscriptionStatus,
          tuition_subscription_id: enrollment.tuitionSubscriptionId,
          fee_subscription_id: enrollment.feeSubscriptionId,
        },
        "cheer"
      )
    ),
  ]

  return paymentStatuses.filter((status) => status === "ready_to_pay").length
}

export function buildActionItems(
  enrollments: EnrollmentDisplayRecord[],
  cheerEnrollments: CheerEnrollmentDisplayRecord[],
  classBilling: ClassBillingRecord[],
  cheerBilling: CheerBillingRecord[]
) {
  const readyToPay = countEnrollmentsReadyToPay(enrollments, cheerEnrollments)
  const missingBilling = classBilling.filter(
    (classRecord) =>
      (!classRecord.stripePriceId ||
        !classRecord.billingDay ||
        !classRecord.programType)
  ).length + cheerBilling.filter(
    (teamRecord) =>
      (!teamRecord.tuitionPriceId ||
        !teamRecord.feePriceId ||
        !teamRecord.billingDay ||
        !teamRecord.programType)
  ).length

  return [
    {
      label: "Ready to bill",
      value: String(readyToPay),
      detail: readyToPay
        ? "Approved class or cheer enrollments awaiting checkout"
        : "No approved enrollments waiting for payment",
      tone: readyToPay ? "warning" : "success",
    },
    {
      label: "Class billing setup",
      value: String(missingBilling),
      detail: "Classes and cheer teams require additional setup",
      tone: missingBilling ? "warning" : "success",
    },
  ] satisfies OperationsActionItem[]
}
