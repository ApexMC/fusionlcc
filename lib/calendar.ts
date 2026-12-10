import { shiftDateKey } from "@/lib/date_keys"
import { formatLocalTime } from "@/lib/local_time"

export type CalendarSession = {
  sessionId: string
  classId: string
  className: string
  sessionDate: string
  startsAt: string | null
  endsAt: string | null
  status: string
  type: string | null
  timeLabel: string
  athleteNames?: string[]
  /** Personal calendars only: who is expected, with any absence they reported. */
  athletes?: CalendarSessionAthlete[]
}

export type CalendarSessionAthlete = {
  athleteId: string
  athleteName: string
  enrollmentId: string | null
  absence: { status: "pending" | "confirmed"; reason: string | null } | null
}

/** The public class calendar shows the next 30 days. */
export const publicCalendarDaysAhead = 30
/** Family calendars and the subscription feed look further ahead. */
export const personalCalendarDaysAhead = 90

export function getCalendarDateRange(
  todayDateKey: string,
  daysAhead = publicCalendarDaysAhead
) {
  return {
    startsOn: `${todayDateKey.slice(0, 7)}-01`,
    endsOn: shiftDateKey(todayDateKey, daysAhead),
  }
}

export type CalendarDateRange = ReturnType<typeof getCalendarDateRange>

export function formatSessionTimeLabel(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined
) {
  const startTime = startsAt ? formatLocalTime(startsAt) : null
  const endTime = endsAt ? formatLocalTime(endsAt) : null

  if (startTime && endTime) {
    return `${startTime} - ${endTime}`
  }

  return startTime ?? endTime ?? "Time TBD"
}
