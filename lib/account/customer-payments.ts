import { organizationTimeZone } from "@/lib/date_keys"
import {
  enrollmentPaymentStatusDetails,
  UNPAID_ENROLLMENT_PAYMENT_STATUSES,
  type EnrollmentPaymentStatus,
  type ParentAthleteSummary,
} from "@/lib/account/parent-enrollments"

export const CUSTOMER_PAYMENT_FILTERS = [
  "all",
  "attention",
  "payment_failed",
  "ready_to_pay",
  "not_started",
  "pending",
  "paid_up",
  "no_enrollments",
] as const

export type CustomerPaymentFilter = (typeof CUSTOMER_PAYMENT_FILTERS)[number]

export const customerPaymentFilterDetails: Record<
  CustomerPaymentFilter,
  { label: string; description: string }
> = {
  all: { label: "All families", description: "Every customer account." },
  attention: {
    label: "Needs attention",
    description: "At least one enrollment is past due, awaiting checkout, or not billing.",
  },
  payment_failed: enrollmentPaymentStatusDetails.payment_failed,
  ready_to_pay: enrollmentPaymentStatusDetails.ready_to_pay,
  not_started: enrollmentPaymentStatusDetails.not_started,
  pending: enrollmentPaymentStatusDetails.pending,
  paid_up: {
    label: "Paid up",
    description: "Every enrollment is paid or waived. Pending requests are not owed yet.",
  },
  no_enrollments: enrollmentPaymentStatusDetails.no_enrollments,
}

export function parseCustomerPaymentFilter(value: unknown): CustomerPaymentFilter {
  return CUSTOMER_PAYMENT_FILTERS.find((filter) => filter === value) ?? "all"
}

/** "all", "class", "cheer", or one program such as "class:12" or "cheer:4". */
export function parseCustomerProgramFilter(value: unknown) {
  return typeof value === "string" && /^(all|class|cheer)(:[\w-]{1,64})?$/.test(value)
    ? value
    : "all"
}

export type CustomerEnrollment = {
  key: string
  kind: "class" | "cheer"
  enrollmentId: string
  programKey: string
  programName: string
  athleteId: string
  athleteName: string
  scheduleLabel: string | null
  status: string
  paymentStatus: EnrollmentPaymentStatus
  subscriptionStatus: string | null
  currentPeriodEnd: string | null
  subscriptionEndsAt?: string | null
}

export function getAthleteName(firstName: string | null | undefined, lastName: string | null | undefined) {
  return [firstName, lastName].filter(Boolean).join(" ") || "Unnamed athlete"
}

function programId(id: string | null, name: string) {
  return id ?? name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 64)
}

export function getCustomerEnrollments(athletes: ParentAthleteSummary[] | undefined): CustomerEnrollment[] {
  return (athletes ?? []).flatMap((athlete) => {
    const athleteName = getAthleteName(athlete.firstName, athlete.lastName)
    const shared = { athleteId: athlete.athleteId, athleteName }

    return [
      ...athlete.enrollments.map((enrollment) => ({
        ...shared,
        key: `class:${enrollment.enrollmentId}`,
        kind: "class" as const,
        enrollmentId: enrollment.enrollmentId,
        programKey: `class:${programId(enrollment.classId, enrollment.className)}`,
        programName: enrollment.className,
        scheduleLabel: enrollment.scheduleLabel,
        status: enrollment.status,
        paymentStatus: enrollment.paymentStatus,
        subscriptionStatus: enrollment.subscriptionStatus,
        currentPeriodEnd: enrollment.currentPeriodEnd,
        subscriptionEndsAt: enrollment.subscriptionEndsAt,
      })),
      ...athlete.cheerEnrollments.map((enrollment) => ({
        ...shared,
        key: `cheer:${enrollment.enrollmentId}`,
        kind: "cheer" as const,
        enrollmentId: enrollment.enrollmentId,
        programKey: `cheer:${programId(enrollment.teamId, enrollment.teamName)}`,
        programName: enrollment.teamName,
        scheduleLabel: enrollment.scheduleLabel,
        status: enrollment.status,
        paymentStatus: enrollment.paymentStatus,
        subscriptionStatus: enrollment.subscriptionStatus,
        currentPeriodEnd: enrollment.currentPeriodEnd,
        subscriptionEndsAt: enrollment.subscriptionEndsAt,
      })),
    ]
  })
}

export function matchesProgramFilter(enrollment: CustomerEnrollment, program: string) {
  return program === "all" || program === enrollment.kind || program === enrollment.programKey
}

export function isUnpaidEnrollment(enrollment: Pick<CustomerEnrollment, "paymentStatus">) {
  return UNPAID_ENROLLMENT_PAYMENT_STATUSES.includes(enrollment.paymentStatus)
}

/** Whether one enrollment is a reason its family matches the filter. */
export function isPaymentFilterMatch(enrollment: CustomerEnrollment, filter: CustomerPaymentFilter) {
  if (filter === "attention") return isUnpaidEnrollment(enrollment)
  if (filter === "paid_up") return ["paid", "payment_not_required"].includes(enrollment.paymentStatus)
  if (filter === "all" || filter === "no_enrollments") return false
  return enrollment.paymentStatus === filter
}

/** Families match when any in-scope enrollment matches; "paid up" needs all of them settled. */
export function matchesPaymentFilter(enrollments: CustomerEnrollment[], filter: CustomerPaymentFilter) {
  switch (filter) {
    case "all":
      return true
    case "no_enrollments":
      return enrollments.length === 0
    case "paid_up":
      return !enrollments.some(isUnpaidEnrollment) &&
        enrollments.some((enrollment) => isPaymentFilterMatch(enrollment, "paid_up"))
    default:
      return enrollments.some((enrollment) => isPaymentFilterMatch(enrollment, filter))
  }
}

export function getProgramOptions(enrollments: CustomerEnrollment[]) {
  const programs = new Map<string, { value: string; label: string; kind: "class" | "cheer" }>()
  for (const enrollment of enrollments) {
    if (!programs.has(enrollment.programKey)) {
      programs.set(enrollment.programKey, {
        value: enrollment.programKey,
        label: enrollment.kind === "cheer" ? `${enrollment.programName} (cheer)` : enrollment.programName,
        kind: enrollment.kind,
      })
    }
  }
  const sorted = [...programs.values()].sort((a, b) =>
    a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind === "class" ? -1 : 1)

  return [
    { value: "all", label: "All programs" },
    { value: "class", label: "All classes" },
    { value: "cheer", label: "All cheer teams" },
    ...sorted.map(({ value, label }) => ({ value, label })),
  ]
}

const billingDateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: organizationTimeZone,
})

function formatBillingDate(value: string | null) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? billingDateFormat.format(date) : null
}

/** Stripe advances the period on a failed renewal, so only settled enrollments get a date. */
export function getBillingDateText(enrollment: Pick<CustomerEnrollment, "paymentStatus" | "subscriptionStatus" | "currentPeriodEnd" | "subscriptionEndsAt">) {
  if (enrollment.paymentStatus !== "paid") return null
  const endDate = formatBillingDate(enrollment.subscriptionEndsAt ?? null)
  if (endDate) return `Ends ${endDate}`
  const date = formatBillingDate(enrollment.currentPeriodEnd)
  if (!date) return null
  return enrollment.subscriptionStatus === "trialing" ? `First charge ${date}` : `Paid through ${date}`
}
