import "server-only"

import { getDateKey, shiftDateKey } from "@/lib/date_keys"
import { formatSessionTimeLabel, getCalendarDateRange, personalCalendarDaysAhead, type CalendarSession, type CalendarSessionAthlete } from "@/lib/calendar"
import { applyWaitlist, fetchWaitlistedEnrollments } from "@/lib/account/waitlist"
import { absenceKey, fetchFamilyAbsenceReports, type AbsenceReport } from "@/lib/account/absences"
import { isClassPaymentWaived, isClassPaymentWaiverCheerEnrollment } from "@/lib/account/parent-enrollments"
import type { CoachDashboardData } from "@/lib/account/types"
import { getClassSessionReviewData } from "@/lib/account/data/admin"
import { buildCheerBillingRows, buildCheerScheduleRows, buildCheerSessionRows, buildCheerTeamNameById, buildClassBillingRows, buildClassNameById, buildClassOptions, buildClassScheduleRows, buildClassSessionRows, buildScheduleSeasonRows, filterActiveSeasonScheduleRows } from "@/lib/account/data/builders"
import { fetchBlockedCheerEnrollments, fetchBlockedClassEnrollmentAthleteIds, fetchCheerScheduleRows, fetchCheerSessionRows, fetchCheerTeams, fetchClassScheduleRows, fetchClassSessionAttendanceRows, fetchClassSessionRows, fetchClasses, fetchParentAthletes, fetchParentCheerEnrollments, fetchParentEnrollments, fetchScheduleSeasons, getDeadPeriods } from "@/lib/account/data/fetchers"
import { rosterEnrollmentStatuses, toDisplayCheerEnrollment, toDisplayEnrollment } from "@/lib/account/data/shared"
import { getCoachTimeClockData } from "@/lib/account/data/time-clock"

export async function getCheerTryoutRequestData(userId: string) {
  const [athletes, teams] = await Promise.all([
    fetchParentAthletes(userId),
    fetchCheerTeams(),
  ])
  const blockedCheerEnrollments = await fetchBlockedCheerEnrollments(
    athletes.map((athlete) => String(athlete.athlete_id))
  )
  const blockedTeamIdsByAthleteId = blockedCheerEnrollments.reduce(
    (teamIdsByAthleteId, enrollment) => {
      if (
        enrollment.athlete_id === null ||
        enrollment.athlete_id === undefined ||
        enrollment.team_id === null ||
        enrollment.team_id === undefined
      ) {
        return teamIdsByAthleteId
      }

      const athleteId = String(enrollment.athlete_id)
      const teamIds = teamIdsByAthleteId.get(athleteId) ?? new Set<string>()
      teamIds.add(String(enrollment.team_id))
      teamIdsByAthleteId.set(athleteId, teamIds)

      return teamIdsByAthleteId
    },
    new Map<string, Set<string>>()
  )

  return {
    athletes: athletes.map((athlete) => ({
      athleteId: String(athlete.athlete_id),
      athleteName:
        [athlete.first_name, athlete.last_name].filter(Boolean).join(" ") ||
        `Athlete #${athlete.athlete_id}`,
      blockedCheerTeamIds: Array.from(
        blockedTeamIdsByAthleteId.get(String(athlete.athlete_id)) ?? []
      ),
    })),
    teams: teams.map((team) => ({
      teamId: String(team.team_id),
      teamName: team.team_name?.trim() || `Team #${team.team_id}`,
    })),
  }
}

export async function getClassRegistrationRequestData(userId: string) {
  const athletes = await fetchParentAthletes(userId)

  return {
    athletes: athletes.map(athlete => ({
      athlete_id: String(athlete.athlete_id),
      first_name: athlete.first_name ?? "",
      last_name: athlete.last_name ?? "",
    })),
    blockedEnrollmentAthleteIds: await fetchBlockedClassEnrollmentAthleteIds(
      athletes.map((athlete) => String(athlete.athlete_id))
    ),
  }
}

export async function getCoachDashboardData(
  userId: string
): Promise<CoachDashboardData> {
  const [classSessions, timeClock] = await Promise.all([
    getClassSessionReviewData(),
    getCoachTimeClockData(userId),
  ])

  return { classSessions, timeClock }
}

export async function fetchParentEnrollmentData(userId: string) {
  const [
    athletes,
    classes,
    classScheduleRows,
    scheduleSeasonRows,
    cheerTeams,
    cheerScheduleRows,
  ] =
    await Promise.all([
      fetchParentAthletes(userId),
      fetchClasses(),
      fetchClassScheduleRows(),
      fetchScheduleSeasons(),
      fetchCheerTeams(),
      fetchCheerScheduleRows(),
    ])
  const athleteIds = athletes.map((athlete) => String(athlete.athlete_id))
  const [parentEnrollmentRows, parentCheerEnrollmentRows] = await Promise.all([
    fetchParentEnrollments(athleteIds),
    fetchParentCheerEnrollments(athleteIds),
  ])
  const waitlisted = await fetchWaitlistedEnrollments(
    parentEnrollmentRows.map((row) => String(row.enrollment_id))
  )
  const enrollments = applyWaitlist(parentEnrollmentRows.map(toDisplayEnrollment), waitlisted)
  const cheerBilling = buildCheerBillingRows(cheerTeams)
  const cheerTeamNameById = buildCheerTeamNameById(cheerBilling)
  const cheerSchedules = buildCheerScheduleRows(
    cheerScheduleRows,
    cheerTeamNameById
  )
  const athleteById = new Map(
    athletes.map((athlete) => [String(athlete.athlete_id), athlete])
  )
  const cheerScheduleById = new Map(
    cheerSchedules.map((schedule) => [schedule.scheduleId, schedule])
  )
  const cheerEnrollments = parentCheerEnrollmentRows.map((enrollment) =>
    toDisplayCheerEnrollment(enrollment, {
      athleteById,
      parentById: new Map(),
      teamNameById: cheerTeamNameById,
      scheduleById: cheerScheduleById,
    })
  )
  const scheduleSeasons = buildScheduleSeasonRows(scheduleSeasonRows)
  const activeSeasonScheduleRows = filterActiveSeasonScheduleRows(
    classScheduleRows,
    scheduleSeasons
  )
  const classNameById = buildClassNameById(buildClassBillingRows(classes))
  const classSchedules = buildClassScheduleRows(
    classScheduleRows,
    classNameById,
    new Map(scheduleSeasons.map((season) => [season.seasonId, season])),
    new Map(),
    new Map()
  )

  return {
    athletes: athletes.map((athlete) => {
      const athleteId = String(athlete.athlete_id)
      const athleteName = [athlete.first_name, athlete.last_name]
        .filter(Boolean)
        .join(" ")
      const athleteCheerEnrollments = cheerEnrollments.filter(
        (enrollment) => enrollment.athleteId === athleteId
      )
      const hasCheerEnrollment = athleteCheerEnrollments.some(
        isClassPaymentWaiverCheerEnrollment
      )

      return {
        athleteId,
        athleteName: athleteName || "Unnamed athlete",
        enrollments: enrollments
          .filter((enrollment) => enrollment.athleteId === athleteId)
          .map((enrollment) => isClassPaymentWaived({
            stripe_subscription_id: enrollment.stripeSubscriptionId,
            subscription_status: enrollment.subscriptionStatus,
          }, hasCheerEnrollment)
            ? { ...enrollment, paymentStatus: "payment_not_required" }
            : enrollment),
        cheerEnrollments: athleteCheerEnrollments,
      }
    }),
    classOptions: buildClassOptions(classes, activeSeasonScheduleRows),
    classSchedules,
    cheerSchedules,
    classNameById,
    cheerTeamNameById,
  }
}

function toCalendarAthletes(
  athletes: { athleteId: string; athleteName: string; enrollmentId: string | null }[],
  findReport: (athleteId: string) => AbsenceReport | undefined
): CalendarSessionAthlete[] {
  const byAthlete = new Map<string, CalendarSessionAthlete>()

  for (const athlete of athletes) {
    if (byAthlete.has(athlete.athleteId)) continue
    const report = findReport(athlete.athleteId)
    byAthlete.set(athlete.athleteId, {
      ...athlete,
      absence: report ? { status: report.status, reason: report.reason } : null,
    })
  }

  return Array.from(byAthlete.values()).sort((first, second) =>
    first.athleteName.localeCompare(second.athleteName)
  )
}

export async function getParentDashboardData(
  userId: string,
  todayDateKey: string,
  { daysAhead = personalCalendarDaysAhead }: { daysAhead?: number } = {}
) {
  const [data, deadPeriods, absenceReports] = await Promise.all([
    fetchParentEnrollmentData(userId),
    getDeadPeriods(),
    fetchFamilyAbsenceReports(userId),
  ])
  // Ownership comes from fetchParentAthletes(userId); never load another family's roster.
  const enrollments = data.athletes.flatMap((athlete) => athlete.enrollments)
    .filter((enrollment) => !enrollment.selectionRequired &&
      rosterEnrollmentStatuses.has(enrollment.status.toLowerCase()))
  const cheerEnrollments = data.athletes.flatMap((athlete) => athlete.cheerEnrollments)
    .filter((enrollment) => !enrollment.selectionRequired &&
      rosterEnrollmentStatuses.has(enrollment.status.toLowerCase()))
  const calendarDateRange = getCalendarDateRange(todayDateKey, daysAhead)
  const weekStartsOn = shiftDateKey(todayDateKey, -new Date(`${todayDateKey}T00:00:00Z`).getUTCDay())
  const weekEndsOn = shiftDateKey(weekStartsOn, 6)
  const dateRange = {
    ...calendarDateRange,
    startsOn: weekStartsOn < calendarDateRange.startsOn ? weekStartsOn : calendarDateRange.startsOn,
  }
  const [classSessionRows, cheerSessionRows, attendanceRows] = await Promise.all([
    enrollments.length ? fetchClassSessionRows(dateRange) : [],
    cheerEnrollments.length ? fetchCheerSessionRows(dateRange) : [],
    fetchClassSessionAttendanceRows(enrollments.map((enrollment) => enrollment.enrollmentId)),
  ])
  const classSessions = buildClassSessionRows({
    sessionRows: classSessionRows,
    schedules: data.classSchedules,
    classNameById: data.classNameById,
    enrollments,
    attendanceRows,
  }).flatMap<CalendarSession>((session) => {
    const sessionDate = getDateKey(session.sessionDate)

    if (!session.classId || !sessionDate || !session.expectedAthletes.length) {
      return []
    }

    return [{
      sessionId: `class:${session.sessionId}`,
      classId: `class:${session.classId}`,
      className: session.className,
      sessionDate,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      status: session.status,
      type: session.type,
      timeLabel: formatSessionTimeLabel(session.startsAt, session.endsAt),
      athleteNames: Array.from(new Map(session.expectedAthletes.map(
        (athlete) => [athlete.athleteId, athlete.athleteName]
      )).values()).sort(),
      athletes: toCalendarAthletes(
        session.expectedAthletes.map((athlete) => ({
          athleteId: athlete.athleteId,
          athleteName: athlete.athleteName,
          enrollmentId: athlete.enrollmentId,
        })),
        (athleteId) => absenceReports.get(absenceKey("class", String(session.sessionId), athleteId))
      ),
    }]
  })
  const cheerSessions = buildCheerSessionRows({
    sessionRows: cheerSessionRows,
    schedules: data.cheerSchedules,
    teamNameById: data.cheerTeamNameById,
  }).flatMap<CalendarSession>((session) => {
    const sessionDate = getDateKey(session.sessionDate)
    const athletes = cheerEnrollments.filter((enrollment) =>
      enrollment.teamId === session.teamId &&
      (!enrollment.scheduleId || !session.scheduleId || enrollment.scheduleId === session.scheduleId)
    )

    if (!session.teamId || !sessionDate || !athletes.length) {
      return []
    }

    return [{
      sessionId: `cheer:${session.sessionId}`,
      classId: `cheer:${session.teamId}`,
      className: `${session.teamName} (Cheer)`,
      sessionDate,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      status: session.status,
      type: session.type,
      timeLabel: formatSessionTimeLabel(session.startsAt, session.endsAt),
      athleteNames: Array.from(new Map(athletes.map(
        (athlete) => [athlete.athleteId, athlete.athleteName]
      )).values()).sort(),
      athletes: toCalendarAthletes(
        athletes.flatMap((athlete) => athlete.athleteId ? [{
          athleteId: athlete.athleteId,
          athleteName: athlete.athleteName,
          enrollmentId: athlete.enrollmentId,
        }] : []),
        (athleteId) => absenceReports.get(absenceKey("cheer", String(session.sessionId), athleteId))
      ),
    }]
  })

  const sessions = [...classSessions, ...cheerSessions]
  const weeklyEventCount = sessions.filter((session) =>
    session.sessionDate >= weekStartsOn && session.sessionDate <= weekEndsOn &&
    !["canceled", "cancelled"].includes(session.status.trim().toLowerCase())
  ).length

  return {
    athletes: data.athletes,
    classOptions: data.classOptions,
    weeklyEventCount,
    calendar: {
      sessions: sessions.filter((session) => session.sessionDate >= calendarDateRange.startsOn).sort((first, second) =>
        first.sessionDate.localeCompare(second.sessionDate) ||
        (first.startsAt ?? "").localeCompare(second.startsAt ?? "") ||
        first.className.localeCompare(second.className)
      ),
      deadPeriods: deadPeriods.map((period) => ({
        ...period,
        startsAt: getDateKey(period.startsAt) || null,
        endsAt: getDateKey(period.endsAt) || null,
      })),
    },
  }
}
