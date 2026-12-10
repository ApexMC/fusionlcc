import { organizationTimeZone } from "@/lib/date_keys"
import type {
  ClassOption,
  ClassScheduleOption,
  EnrollmentDisplayRecord,
} from "@/lib/account/types"

type CheckoutResponse = {
  url?: string
  error?: string
}

export function isActiveSubscription(enrollment: {
  subscriptionStatus: string | null
}) {
  return ["active", "trialing", "past_due"].includes(
    enrollment.subscriptionStatus ?? ""
  )
}

export function formatDate(value: string | null) {
  if (!value) {
    return "Not available"
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value))
}

export function formatCurrentPeriod(start: string | null, end: string | null) {
  if (!start && !end) {
    return "Not started"
  }

  return `${formatDate(start)} to ${formatDate(end)}`
}

export function formatBillingDay(day: number) {
  const lastTwoDigits = day % 100
  const suffix =
    lastTwoDigits >= 11 && lastTwoDigits <= 13
      ? "th"
      : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"

  return `${day}${suffix} of each month`
}

export function getScheduleOptions(
  enrollment: EnrollmentDisplayRecord,
  classOptions: ClassOption[]
) {
  if (!enrollment.classId) {
    return [] as ClassScheduleOption[]
  }

  return (
    classOptions.find((option) => option.classId === enrollment.classId)
      ?.schedules ?? []
  )
}

export function getDefaultScheduleSelection(
  enrollment: EnrollmentDisplayRecord,
  scheduleOptions: ClassScheduleOption[]
) {
  if (
    enrollment.scheduleId &&
    scheduleOptions.some((option) => option.scheduleId === enrollment.scheduleId)
  ) {
    return enrollment.scheduleId
  }

  return scheduleOptions[0]?.scheduleId ?? ""
}

/** Starts Stripe Checkout and returns its URL, or throws the server's message. */
export async function requestCheckoutUrl(path: string) {
  const response = await fetch(path, { method: "POST" })
  const data = (await response.json().catch(() => ({}))) as CheckoutResponse

  if (!response.ok || !data.url) {
    throw new Error(data.error ?? "Checkout session could not be created.")
  }

  return data.url
}
