import * as React from "react"
import type { ClassSessionAttendanceStatus, ClassSessionDisplayRecord, ClassSessionExpectedAthlete } from "@/lib/account/types"
import { dateKeyToLocalDate, getDateKey, getDateKeyInTimeZone as getLocalDateKey, organizationTimeZone, shiftDateKey } from "@/lib/date_keys"
import { normalizeLocalTime } from "@/lib/local_time"
import { formatSessionTime as formatTime, getSessionScheduleDisplay as getScheduleDisplay, normalizeDateRange } from "@/lib/account/session_presentation"

export const attendanceOptions = [
  { value: "present", label: "Present" },
  { value: "absent", label: "Unexcused absence" },
  { value: "excused", label: "Excused absence" },
  { value: "late", label: "Late" },
] as const

export const attendanceFilterOptions = [
  { value: "all", label: "All attendance" },
  { value: "incomplete", label: "Needs review" },
  { value: "complete", label: "Complete" },
  { value: "empty", label: "No athletes" },
] as const

export const sortOptions = [
  { value: "date", label: "Session date" },
  { value: "class", label: "Class" },
  { value: "schedule", label: "Schedule" },
  { value: "status", label: "Status" },
  { value: "expected", label: "Expected athletes" },
  { value: "reviewed", label: "Attendance reviewed" },
] as const

export const selectControlClassName = "h-8 rounded-lg border border-input bg-background px-2 text-sm"
export const defaultHistoryDays = 7

export type AttendanceDraft = {
  attendanceStatus: ClassSessionAttendanceStatus | ""
  notes: string
  reviewedAt: string | null
}

export type AttendanceFilter = (typeof attendanceFilterOptions)[number]["value"]
export type SortKey = (typeof sortOptions)[number]["value"]
export type SortDirection = "asc" | "desc"

export type FilterOption = {
  value: string
  label: string
}

export function getDefaultDateRange() {
  const endDate = getLocalDateKey()

  return {
    dateFrom: shiftDateKey(endDate, -(defaultHistoryDays - 1)),
    dateTo: endDate,
  }
}

export function formatDateTime(value: string | null) {
  if (!value) {
    return "Not reviewed"
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date)
}

export function getSessionTime(session: ClassSessionDisplayRecord) {
  return `${formatTime(session.startsAt)} - ${formatTime(session.endsAt)}`
}

export function getTimeSortKey(value: string | null) {
  return normalizeLocalTime(value) ?? ""
}

export function getTimeInputValue(value: string | null) {
  return getTimeSortKey(value)
}

export function getTimeMinutes(value: string | null) {
  const timeKey = getTimeSortKey(value)

  if (!timeKey) {
    return null
  }

  const [hour, minute] = timeKey.split(":").map(Number)

  return hour * 60 + minute
}

export function getSessionDurationMinutes(session: ClassSessionDisplayRecord) {
  const startsAt = getTimeMinutes(session.startsAt)
  const endsAt = getTimeMinutes(session.endsAt)

  if (startsAt === null || endsAt === null || endsAt <= startsAt) {
    return 60
  }

  return endsAt - startsAt
}

export function getAttendanceSummary(session: ClassSessionDisplayRecord) {
  const reviewed = session.expectedAthletes.filter(
    (athlete) => athlete.attendanceStatus
  ).length

  return {
    reviewed,
    total: session.expectedAthletes.length,
  }
}

export function getAttendanceCompletion(session: ClassSessionDisplayRecord) {
  const { reviewed, total } = getAttendanceSummary(session)

  if (total === 0) {
    return "empty"
  }

  if (reviewed === 0) {
    return "not-started"
  }

  if (reviewed === total) {
    return "complete"
  }

  return "partial"
}

export function matchesAttendanceFilter(
  session: ClassSessionDisplayRecord,
  filter: AttendanceFilter
) {
  const completion = getAttendanceCompletion(session)

  if (filter === "all") {
    return true
  }

  if (filter === "incomplete") {
    return completion === "not-started" || completion === "partial"
  }

  return completion === filter
}

export function getScheduleFilterValue(session: ClassSessionDisplayRecord) {
  if (session.scheduleId) {
    return `schedule:${session.scheduleId}`
  }

  if (session.scheduleLabel) {
    return `label:${session.scheduleLabel}`
  }

  return "unscheduled"
}

export function normalizeSessionStatus(status: string | null | undefined) {
  return status?.trim().toLowerCase() || "scheduled"
}

export function isScheduledSession(session: ClassSessionDisplayRecord) {
  return normalizeSessionStatus(session.status) === "scheduled"
}

export function isFutureScheduledSession(
  session: ClassSessionDisplayRecord,
  todayDateKey: string
) {
  const dateKey = getDateKey(session.sessionDate)

  return Boolean(dateKey && dateKey > todayDateKey && isScheduledSession(session))
}

export function getParentEmailCount(session: ClassSessionDisplayRecord) {
  return new Set(
    session.expectedAthletes
      .map((athlete) => athlete.parentEmail?.trim().toLowerCase())
      .filter(Boolean)
  ).size
}

export function getWeekStartDateKey(dateKey: string) {
  const date = dateKeyToLocalDate(dateKey)

  if (!date) {
    return dateKey || "unknown"
  }

  const day = date.getDay()
  const mondayOffset = day === 0 ? -6 : 1 - day

  return shiftDateKey(dateKey, mondayOffset)
}

export function getWeekEndDateKey(weekStartDateKey: string) {
  return shiftDateKey(weekStartDateKey, 6)
}

export function formatWeekRange(weekStartDateKey: string) {
  if (weekStartDateKey === "unknown") {
    return "Week TBD"
  }

  const start = dateKeyToLocalDate(weekStartDateKey)
  const end = dateKeyToLocalDate(getWeekEndDateKey(weekStartDateKey))

  if (!start || !end) {
    return weekStartDateKey
  }

  const monthDayFormatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  })
  const fullFormatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })

  return `${monthDayFormatter.format(start)} - ${fullFormatter.format(end)}`
}

export function groupSessionsByWeek(sessions: ClassSessionDisplayRecord[]) {
  const groupsByWeek = new Map<
    string,
    {
      weekStartDateKey: string
      sessions: ClassSessionDisplayRecord[]
    }
  >()

  sessions.forEach((session) => {
    const weekStartDateKey = getWeekStartDateKey(getDateKey(session.sessionDate))
    const group =
      groupsByWeek.get(weekStartDateKey) ??
      ({
        weekStartDateKey,
        sessions: [],
      } satisfies {
        weekStartDateKey: string
        sessions: ClassSessionDisplayRecord[]
      })

    group.sessions.push(session)
    groupsByWeek.set(weekStartDateKey, group)
  })

  return Array.from(groupsByWeek.values()).sort((first, second) =>
    compareText(first.weekStartDateKey, second.weekStartDateKey)
  )
}

export function getAttendanceVariant(status: string | null) {
  if (status === "present") {
    return "success" as const
  }

  if (status === "late" || status === "excused") {
    return "warning" as const
  }

  if (status === "absent") {
    return "destructive" as const
  }

  return "outline" as const
}

export function matchesSearch(session: ClassSessionDisplayRecord, query: string) {
  const normalizedQuery = query.trim().toLowerCase()

  if (!normalizedQuery) {
    return true
  }

  return [
    session.sessionId,
    session.className,
    session.scheduleLabel,
    session.sessionDate,
    session.status,
    session.type,
    getSessionTime(session),
    ...session.expectedAthletes.flatMap((athlete) => [
      athlete.athleteName,
      athlete.parentName,
      athlete.parentEmail,
      athlete.parentPhone,
    ]),
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(normalizedQuery))
}

export function isInDateRange(
  session: ClassSessionDisplayRecord,
  dateFrom: string,
  dateTo: string
) {
  const dateKey = getDateKey(session.sessionDate)
  const { startDate, endDate } = normalizeDateRange(dateFrom, dateTo)

  if (!dateKey) {
    return !startDate && !endDate
  }

  if (startDate && dateKey < startDate) {
    return false
  }

  if (endDate && dateKey > endDate) {
    return false
  }

  return true
}

export function compareText(first: string, second: string) {
  return first.localeCompare(second, undefined, {
    numeric: true,
    sensitivity: "base",
  })
}

export function applySortDirection(
  comparison: number,
  sortDirection: SortDirection
) {
  return sortDirection === "asc" ? comparison : comparison * -1
}

export function compareDateSessions(
  first: ClassSessionDisplayRecord,
  second: ClassSessionDisplayRecord,
  sortDirection: SortDirection
) {
  const firstDate = getDateKey(first.sessionDate)
  const secondDate = getDateKey(second.sessionDate)

  if (!firstDate && secondDate) {
    return 1
  }

  if (firstDate && !secondDate) {
    return -1
  }

  const comparison = compareText(
    `${firstDate} ${getTimeSortKey(first.startsAt)}`,
    `${secondDate} ${getTimeSortKey(second.startsAt)}`
  )

  return applySortDirection(comparison, sortDirection)
}

export function compareSessions(
  first: ClassSessionDisplayRecord,
  second: ClassSessionDisplayRecord,
  sortKey: SortKey,
  sortDirection: SortDirection
) {
  let comparison = 0

  if (sortKey === "date") {
    comparison = compareDateSessions(first, second, sortDirection)
  } else if (sortKey === "class") {
    comparison = applySortDirection(
      compareText(first.className, second.className),
      sortDirection
    )
  } else if (sortKey === "schedule") {
    comparison = applySortDirection(
      compareText(getScheduleDisplay(first), getScheduleDisplay(second)),
      sortDirection
    )
  } else if (sortKey === "status") {
    comparison = applySortDirection(
      compareText(first.status, second.status),
      sortDirection
    )
  } else if (sortKey === "expected") {
    comparison = applySortDirection(
      first.expectedAthletes.length - second.expectedAthletes.length,
      sortDirection
    )
  } else if (sortKey === "reviewed") {
    comparison = applySortDirection(
      getAttendanceSummary(first).reviewed - getAttendanceSummary(second).reviewed,
      sortDirection
    )
  }

  if (comparison !== 0) {
    return comparison
  }

  const dateComparison = compareDateSessions(first, second, "asc")

  if (dateComparison !== 0) {
    return dateComparison
  }

  return compareText(first.sessionId, second.sessionId)
}

export function getDefaultSortDirection(sortKey: SortKey): SortDirection {
  if (["class", "schedule", "status"].includes(sortKey)) {
    return "asc"
  }

  return "desc"
}

export function shouldIgnoreRowClick(event: React.MouseEvent<HTMLTableRowElement>) {
  const target = event.target

  return (
    target instanceof HTMLElement &&
    Boolean(target.closest("button,a,input,select,textarea,[role='menuitem']"))
  )
}

export function getAttendanceKey(athlete: ClassSessionExpectedAthlete) {
  return athlete.attendanceKey ?? athlete.enrollmentId
}

// Unreviewed athletes whose parent reported an absence start as excused, with
// the parent's reason as the note, so staff only need to confirm by saving.
export function getInitialDraft(athlete: ClassSessionExpectedAthlete): AttendanceDraft {
  const reported = !athlete.attendanceStatus && athlete.reportedAbsence

  return {
    attendanceStatus: athlete.attendanceStatus ?? (reported ? "excused" : ""),
    notes: athlete.attendanceNotes ?? (reported ? athlete.reportedAbsence!.note : ""),
    reviewedAt: athlete.attendanceReviewedAt,
  }
}

export function buildDrafts(athletes: ClassSessionExpectedAthlete[]) {
  return athletes.reduce<Record<string, AttendanceDraft>>((drafts, athlete) => {
    drafts[getAttendanceKey(athlete)] = getInitialDraft(athlete)

    return drafts
  }, {})
}
