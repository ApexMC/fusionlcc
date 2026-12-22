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

type ScheduleBreak = { periodId: string; startsAt: string | null; endsAt: string | null }

export type ScheduleEntry =
  | { kind: "session"; key: string; dateKey: string; session: CalendarSession }
  | { kind: "break"; key: string; dateKey: string; startsAt: string; endsAt: string }

/** Sessions and breaks from today on, in date order, for list views. */
export function getUpcomingSchedule(
  sessions: CalendarSession[],
  breaks: ScheduleBreak[],
  todayDateKey: string,
  daysAhead = personalCalendarDaysAhead
): ScheduleEntry[] {
  const { endsOn } = getCalendarDateRange(todayDateKey, daysAhead)
  const entries: ScheduleEntry[] = []

  for (const { periodId, startsAt, endsAt } of breaks) {
    if (!startsAt || !endsAt || endsAt < todayDateKey || startsAt > endsOn) continue
    entries.push({
      kind: "break",
      key: `break:${periodId}`,
      // A break already under way belongs at the top of the list.
      dateKey: startsAt < todayDateKey ? todayDateKey : startsAt,
      startsAt,
      endsAt,
    })
  }

  for (const session of sessions) {
    if (session.sessionDate < todayDateKey) continue
    entries.push({ kind: "session", key: session.sessionId, dateKey: session.sessionDate, session })
  }

  // Sorting is stable, so sessions on one day keep their time order.
  return entries.sort((first, second) => first.dateKey.localeCompare(second.dateKey))
}
