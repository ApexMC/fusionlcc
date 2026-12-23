import { getDateKeyInTimeZone, organizationTimeZone, parseDateKeyParts } from "@/lib/date_keys"

export function formatEnrollmentRequestDateTime(value: string | null) {
  if (!value) {
    return "Unknown"
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return "Unknown"
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date)
}

/** The request's calendar day, for lists where the time would only add noise. */
export function formatEnrollmentRequestDate(value: string | null) {
  const date = value ? new Date(value) : null

  if (!date || Number.isNaN(date.getTime())) {
    return "Unknown"
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date)
}

/**
 * How long a request has waited, in calendar days. `today` is a date key from
 * the server, so the server and the browser always render the same text.
 */
export function formatEnrollmentRequestAge(value: string | null, today: string) {
  const date = value ? new Date(value) : null
  const end = parseDateKeyParts(today)
  const start = date && !Number.isNaN(date.getTime())
    ? parseDateKeyParts(getDateKeyInTimeZone(date))
    : null

  if (!start || !end) {
    return null
  }

  const days = Math.round(
    (Date.UTC(end.year, end.month - 1, end.day) -
      Date.UTC(start.year, start.month - 1, start.day)) /
      86_400_000
  )

  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`
}
