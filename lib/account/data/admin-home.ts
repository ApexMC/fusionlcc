import "server-only"

import { getAssignedCoachIdsBySchedule } from "@/lib/account/coach-assignments"
import { buildCheerBillingRows, buildCheerScheduleRows, buildCheerSessionRows, buildCheerTeamNameById, buildClassBillingRows, buildClassNameById, buildClassScheduleRows, buildClassSessionRows, buildScheduleSeasonRows } from "@/lib/account/data/builders"
import { fetchCheerEnrollments, fetchCheerScheduleRows, fetchCheerSessionRows, fetchCheerTeams, fetchClassScheduleRows, fetchClassSessionAttendanceRows, fetchClassSessionRows, fetchClasses, fetchEnrollments, fetchScheduleSeasons } from "@/lib/account/data/fetchers"
import { countEnrollmentsReadyToPay } from "@/lib/account/data/metrics"
import { rosterEnrollmentStatuses, toDisplayCheerEnrollment, toDisplayEnrollment, toId } from "@/lib/account/data/shared"
import { fetchCoachProfiles } from "@/lib/account/data/time-clock"
import { isMissingSchemaError } from "@/lib/account/schema-errors"
import type { ClassSessionDisplayRecord } from "@/lib/account/types"
import { contractEnrollmentStatuses } from "@/lib/cheer/contracts"
import { getDateKey, shiftDateKey } from "@/lib/date_keys"
import { createAdminClient } from "@/lib/supabase/admin"

/** Days back that the home page checks for sessions missing attendance. */
export const attendanceLookbackDays = 14
const upcomingCancellationDays = 7

export type TodaySession = {
  key: string
  program: "class" | "cheer"
  sessionId: string
  name: string
  scheduleLabel: string | null
  startsAt: string | null
  endsAt: string | null
  canceled: boolean
  coachNames: string[]
  expected: number
  recorded: number
}

export type UpcomingCancellation = {
  key: string
  program: "class" | "cheer"
  name: string
  date: string
  startsAt: string | null
}

export type ClockedInCoach = {
  entryId: string
  coachName: string
  clockInAt: string
}

export type AdminHomeData = {
  todayDateKey: string
  /** When the data was read, in ms; used to tell which sessions have started. */
  generatedAt: number
  counts: {
    parentAccounts: number
    pendingRequests: number
    totalEnrollments: number
    readyToBill: number
    billingSetupGaps: number
    /** Approved or active cheer enrollments without a current signature. */
    unsignedContracts: number
    activeSchedules: number
    totalSchedules: number
    unfilledAttendanceSessions: number
    pendingTimeEntries: number
  }
  today: {
    sessions: TodaySession[]
    clockedIn: ClockedInCoach[]
    cancellations: UpcomingCancellation[]
    timeClockAvailable: boolean
  }
}

function isCanceled(status: string | null | undefined) {
  return ["canceled", "cancelled"].includes(status?.trim().toLowerCase() ?? "")
}

type CountFilter = { column: string; op: "eq" | "not-null"; value?: string }

/** Exact row count without reading rows; 0 when the table does not exist yet. */
async function countRows(table: string, filters: CountFilter[] = []) {
  let query = createAdminClient().from(table).select("*", { count: "exact", head: true })
  for (const filter of filters) {
    query = filter.op === "eq"
      ? query.eq(filter.column, filter.value ?? "")
      : query.not(filter.column, "is", null)
  }
  const { count, error } = await query

  if (error) {
    if (isMissingSchemaError(error)) return 0
    throw new Error(error.message)
  }

  return count ?? 0
}

function needsAttendance(session: ClassSessionDisplayRecord, todayDateKey: string) {
  const dateKey = getDateKey(session.sessionDate)
  return (
    !isCanceled(session.status) &&
    Boolean(dateKey && dateKey <= todayDateKey) &&
    session.expectedAthletes.length > 0 &&
    session.expectedAthletes.some((athlete) => !athlete.attendanceStatus)
  )
}

type TimeClockRow = { time_clock_id: string | number; coach_user_id: string | null; clock_in_at: string | null }
type CheerAttendanceCountRow = { session_id: string | number }

async function fetchOpenTimeEntries() {
  const { data, error } = await createAdminClient()
    .from("CoachTimeClockEntries")
    .select("time_clock_id,coach_user_id,clock_in_at")
    .is("clock_out_at", null)
    .order("clock_in_at", { ascending: true })
    .limit(50)

  if (error) {
    if (isMissingSchemaError(error)) return null
    throw new Error(error.message)
  }

  return (data ?? []) as TimeClockRow[]
}

async function fetchCheerAttendanceSessionIds(sessionIds: string[]) {
  if (!sessionIds.length) return [] as CheerAttendanceCountRow[]
  const { data, error } = await createAdminClient()
    .from("CheerSessionAttendance")
    .select("session_id")
    .in("session_id", sessionIds)
    .limit(5000)

  if (error) {
    if (isMissingSchemaError(error)) return []
    throw new Error(error.message)
  }

  return (data ?? []) as CheerAttendanceCountRow[]
}

/**
 * Everything the owner/admin home page needs, without loading every family,
 * session, and attendance record: counts come from count queries and session
 * checks are limited to the last two weeks and the coming week.
 */
export async function getAdminHomeData(todayDateKey: string): Promise<AdminHomeData> {
  const classRange = {
    startsOn: shiftDateKey(todayDateKey, -attendanceLookbackDays),
    endsOn: shiftDateKey(todayDateKey, upcomingCancellationDays),
  }
  const cheerRange = { startsOn: todayDateKey, endsOn: classRange.endsOn }

  const [
    parentAccounts,
    pendingClass,
    pendingCheer,
    totalClass,
    totalCheer,
    pendingTimeEntries,
    rosterRows,
    cheerRosterRows,
    classes,
    cheerTeams,
    classScheduleRows,
    seasonRows,
    cheerScheduleRows,
    classSessionRows,
    cheerSessionRows,
    openEntries,
    coachAssignments,
  ] = await Promise.all([
    countRows("Parents"),
    countRows("Enrollments", [{ column: "status", op: "eq", value: "pending" }]),
    countRows("CheerEnrollments", [{ column: "status", op: "eq", value: "pending" }]),
    countRows("Enrollments"),
    countRows("CheerEnrollments"),
    countRows("CoachTimeClockEntries", [
      { column: "status", op: "eq", value: "pending" },
      { column: "clock_out_at", op: "not-null" },
    ]),
    fetchEnrollments({ statuses: Array.from(rosterEnrollmentStatuses) }),
    fetchCheerEnrollments({ statuses: Array.from(rosterEnrollmentStatuses) }),
    fetchClasses(),
    fetchCheerTeams(),
    fetchClassScheduleRows(),
    fetchScheduleSeasons(),
    fetchCheerScheduleRows(),
    fetchClassSessionRows(classRange),
    fetchCheerSessionRows(cheerRange),
    fetchOpenTimeEntries(),
    getAssignedCoachIdsBySchedule(),
  ])

  const enrollments = rosterRows.map(toDisplayEnrollment)
  const classBilling = buildClassBillingRows(classes)
  const cheerBilling = buildCheerBillingRows(cheerTeams)
  const classNameById = buildClassNameById(classBilling)
  const teamNameById = buildCheerTeamNameById(cheerBilling)
  const seasons = buildScheduleSeasonRows(seasonRows)
  const classSchedules = buildClassScheduleRows(
    classScheduleRows,
    classNameById,
    new Map(seasons.map((season) => [season.seasonId, season])),
    new Map(),
    new Map()
  )
  const cheerSchedules = buildCheerScheduleRows(cheerScheduleRows, teamNameById)
  const cheerEnrollments = cheerRosterRows.map((row) =>
    toDisplayCheerEnrollment(row, {
      athleteById: new Map(),
      parentById: new Map(),
      teamNameById,
      scheduleById: new Map(cheerSchedules.map((schedule) => [schedule.scheduleId, schedule])),
    })
  )
  const pastSessionIds = classSessionRows
    .filter((row) => (getDateKey(row.date) ?? "") <= todayDateKey)
    .map((row) => String(row.session_id))
  const cheerSessions = buildCheerSessionRows({
    sessionRows: cheerSessionRows,
    schedules: cheerSchedules,
    teamNameById,
  })
  const todayCheer = cheerSessions.filter((session) => getDateKey(session.sessionDate) === todayDateKey)
  // Each profile is its own Auth request, so read only the coaches shown here:
  // those on today's sessions and anyone clocked in.
  const coachIds = [
    ...classSessionRows
      .filter((row) => getDateKey(row.date) === todayDateKey)
      .map((row) => `class:${toId(row.schedule_id)}`),
    ...todayCheer.map((session) => `cheer:${session.scheduleId}`),
  ]
    .flatMap((scheduleKey) => coachAssignments.bySchedule.get(scheduleKey) ?? [])
    .concat((openEntries ?? []).flatMap((entry) => (entry.coach_user_id ? [entry.coach_user_id] : [])))

  const [attendanceRows, cheerAttendance, profiles] = await Promise.all([
    fetchClassSessionAttendanceRows(undefined, { sessionIds: pastSessionIds }),
    fetchCheerAttendanceSessionIds(todayCheer.map((session) => session.sessionId)),
    fetchCoachProfiles(coachIds),
  ])

  const classSessions = buildClassSessionRows({
    sessionRows: classSessionRows,
    schedules: classSchedules,
    classNameById,
    enrollments,
    attendanceRows,
  })
  const todayClass = classSessions.filter((session) => getDateKey(session.sessionDate) === todayDateKey)
  const recordedByCheerSession = new Map<string, number>()
  for (const row of cheerAttendance) {
    const key = String(row.session_id)
    recordedByCheerSession.set(key, (recordedByCheerSession.get(key) ?? 0) + 1)
  }
  const cheerRosterByTeam = new Map<string, number>()
  for (const enrollment of cheerEnrollments) {
    if (!enrollment.teamId) continue
    cheerRosterByTeam.set(enrollment.teamId, (cheerRosterByTeam.get(enrollment.teamId) ?? 0) + 1)
  }

  const coachNamesFor = (program: "class" | "cheer", scheduleId: string | null) =>
    scheduleId
      ? (coachAssignments.bySchedule.get(`${program}:${scheduleId}`) ?? []).map(
          (userId) => profiles.get(userId)?.coachName ?? "Coach"
        )
      : []

  const sessions: TodaySession[] = [
    ...todayClass.map((session) => ({
      key: `class:${session.sessionId}`,
      program: "class" as const,
      sessionId: session.sessionId,
      name: session.className,
      scheduleLabel: session.scheduleLabel,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      canceled: isCanceled(session.status),
      coachNames: coachNamesFor("class", session.scheduleId),
      expected: session.expectedAthletes.length,
      recorded: session.expectedAthletes.filter((athlete) => athlete.attendanceStatus).length,
    })),
    ...todayCheer.map((session) => ({
      key: `cheer:${session.sessionId}`,
      program: "cheer" as const,
      sessionId: session.sessionId,
      name: session.teamName,
      scheduleLabel: session.scheduleLabel,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      canceled: isCanceled(session.status),
      coachNames: coachNamesFor("cheer", session.scheduleId),
      expected: session.teamId ? cheerRosterByTeam.get(session.teamId) ?? 0 : 0,
      recorded: recordedByCheerSession.get(session.sessionId) ?? 0,
    })),
  ].sort((first, second) => (first.startsAt ?? "").localeCompare(second.startsAt ?? ""))

  const cancellations: UpcomingCancellation[] = [
    ...classSessions.map((session) => ({ program: "class" as const, session, name: session.className })),
    ...cheerSessions.map((session) => ({ program: "cheer" as const, session, name: session.teamName })),
  ]
    .filter(({ session }) => {
      const dateKey = getDateKey(session.sessionDate)
      return isCanceled(session.status) && Boolean(dateKey && dateKey >= todayDateKey)
    })
    .map(({ program, session, name }) => ({
      key: `${program}:${session.sessionId}`,
      program,
      name,
      date: getDateKey(session.sessionDate) ?? todayDateKey,
      startsAt: session.startsAt,
    }))
    .sort((first, second) => first.date.localeCompare(second.date) || (first.startsAt ?? "").localeCompare(second.startsAt ?? ""))

  const currentClassSchedules = classSchedules.filter((schedule) => schedule.seasonIsActive)
  const billingSetupGaps =
    classBilling.filter((record) => !record.stripePriceId || !record.billingDay || !record.programType).length +
    cheerBilling.filter((record) => !record.tuitionPriceId || !record.feePriceId || !record.billingDay || !record.programType).length

  return {
    todayDateKey,
    generatedAt: Date.now(),
    counts: {
      parentAccounts,
      pendingRequests: pendingClass + pendingCheer,
      totalEnrollments: totalClass + totalCheer,
      readyToBill: countEnrollmentsReadyToPay(enrollments, cheerEnrollments),
      billingSetupGaps,
      unsignedContracts: cheerEnrollments.filter(
        (enrollment) =>
          !enrollment.contractSigned &&
          contractEnrollmentStatuses.has(enrollment.status.trim().toLowerCase())
      ).length,
      activeSchedules:
        currentClassSchedules.filter((schedule) => schedule.isActive).length +
        cheerSchedules.filter((schedule) => schedule.isActive).length,
      totalSchedules: currentClassSchedules.length + cheerSchedules.length,
      unfilledAttendanceSessions: classSessions.filter((session) => needsAttendance(session, todayDateKey)).length,
      pendingTimeEntries,
    },
    today: {
      sessions,
      cancellations,
      timeClockAvailable: openEntries !== null,
      clockedIn: (openEntries ?? []).flatMap((entry) =>
        entry.clock_in_at
          ? [{
              entryId: String(toId(entry.time_clock_id)),
              coachName: entry.coach_user_id ? profiles.get(entry.coach_user_id)?.coachName ?? "Coach" : "Coach",
              clockInAt: entry.clock_in_at,
            }]
          : []
      ),
    },
  }
}
