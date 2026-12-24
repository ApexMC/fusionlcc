import "server-only"

import { absenceKey, fetchSessionAbsenceReports, formatAbsenceNote, type AbsenceReport } from "@/lib/account/absences"
import { scopeAllows, type CoachScope } from "@/lib/account/coach-assignments"
import { getRecurringRevenueEstimate } from "@/lib/account/revenue"
import { applyScheduledEnds, fetchScheduledEnds } from "@/lib/account/scheduled-end"
import { applyWaitlist, fetchWaitlistedEnrollments } from "@/lib/account/waitlist"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { buildCheerScheduleRosterCounts } from "@/lib/account/reporting"
import type { AdminDashboardData, AdminReportingData, AthleteRecord, CheerEnrollmentRecord, CheerScheduleDisplayRecord, ClassSessionDisplayRecord, ParentRecord, ReportedAbsence } from "@/lib/account/types"
import { buildAdminEnrollmentAthleteOptions, buildAthleteNamesBySchedule, buildCheerBillingRows, buildCheerScheduleRows, buildCheerSessionRows, buildCheerTeamNameById, buildClassBillingRows, buildClassNameById, buildClassScheduleRows, buildClassSessionRows, buildEnrollmentCountBySchedule, buildReportingAthletes, buildReportingParents, buildScheduleSeasonRows } from "@/lib/account/data/builders"
import { fetchAthletes, fetchCheerEnrollments, fetchCheerScheduleRows, fetchCheerSessionRows, fetchCheerTeams, fetchClassScheduleRows, fetchClassSessionAttendanceRows, fetchClassSessionRows, fetchClasses, fetchEnrollments, fetchParents, fetchScheduleSeasons } from "@/lib/account/data/fetchers"
import { buildActionItems, buildEnrollmentTrend, buildMetrics, buildProgramBreakdown, buildReviewQueueAction, buildStatusBreakdown, type EnrollmentStatusRecord } from "@/lib/account/data/metrics"
import { toDisplayCheerEnrollment, toDisplayEnrollment } from "@/lib/account/data/shared"
import { getAdminTimeClockReviewData } from "@/lib/account/data/time-clock"

// Reuse the same builders across focused pages and the complete dashboard.
export async function fetchClassWorkspaceData() {
  const [enrollmentRows, classes, classScheduleRows, scheduleSeasonRows, waitlisted] =
    await Promise.all([
      fetchEnrollments(),
      fetchClasses(),
      fetchClassScheduleRows(),
      fetchScheduleSeasons(),
      fetchWaitlistedEnrollments(),
    ])
  const enrollments = applyWaitlist(enrollmentRows.map(toDisplayEnrollment), waitlisted)
  const waitlistCountBySchedule = new Map<string, number>()
  for (const enrollment of enrollments) {
    if (!enrollment.waitlistedAt || enrollment.status !== "pending" || !enrollment.scheduleId) continue
    waitlistCountBySchedule.set(enrollment.scheduleId, (waitlistCountBySchedule.get(enrollment.scheduleId) ?? 0) + 1)
  }
  const classBilling = buildClassBillingRows(classes)
  const classNameById = buildClassNameById(classBilling)
  const scheduleSeasons = buildScheduleSeasonRows(scheduleSeasonRows)
  const scheduleSeasonById = new Map(
    scheduleSeasons.map((scheduleSeason) => [
      scheduleSeason.seasonId,
      scheduleSeason,
    ])
  )
  const enrollmentCountBySchedule = buildEnrollmentCountBySchedule(enrollments)
  const athleteNamesBySchedule = buildAthleteNamesBySchedule(enrollments)
  const classSchedules = buildClassScheduleRows(
    classScheduleRows,
    classNameById,
    scheduleSeasonById,
    enrollmentCountBySchedule,
    athleteNamesBySchedule
  ).map((schedule) => ({
    ...schedule,
    waitlistCount: waitlistCountBySchedule.get(schedule.scheduleId) ?? 0,
  }))

  return { enrollments, classBilling, classNameById, scheduleSeasons, classSchedules }
}

export async function fetchCheerWorkspaceData() {
  const [cheerEnrollmentRows, cheerTeams, cheerScheduleRows] = await Promise.all([
    fetchCheerEnrollments(),
    fetchCheerTeams(),
    fetchCheerScheduleRows(),
  ])
  const cheerBilling = buildCheerBillingRows(cheerTeams)
  const cheerTeamNameById = buildCheerTeamNameById(cheerBilling)
  const cheerSchedules = buildCheerScheduleRows(
    cheerScheduleRows,
    cheerTeamNameById,
    buildCheerScheduleRosterCounts(cheerEnrollmentRows, cheerScheduleRows)
  )

  return { cheerEnrollmentRows, cheerBilling, cheerTeamNameById, cheerSchedules }
}

export function buildCheerEnrollments(
  enrollmentRows: CheerEnrollmentRecord[],
  athletes: AthleteRecord[],
  parentById: Map<string, ParentRecord>,
  teamNameById: Map<string, string>,
  schedules: CheerScheduleDisplayRecord[]
) {
  const athleteById = new Map(
    athletes.map((athlete) => [String(athlete.athlete_id), athlete])
  )
  const scheduleById = new Map(
    schedules.map((schedule) => [schedule.scheduleId, schedule])
  )

  return enrollmentRows.map((enrollment) =>
    toDisplayCheerEnrollment(enrollment, {
      athleteById,
      parentById,
      teamNameById,
      scheduleById,
    })
  )
}

export async function getAdminBillingData(): Promise<
  Pick<AdminDashboardData, "classBilling" | "cheerBilling">
> {
  const [classes, teams] = await Promise.all([fetchClasses(), fetchCheerTeams()])

  return {
    classBilling: buildClassBillingRows(classes),
    cheerBilling: buildCheerBillingRows(teams),
  }
}

export async function getAdminSchedulesData(): Promise<
  Pick<AdminDashboardData,
    "classBilling" | "cheerBilling" | "scheduleSeasons" | "classSchedules" | "cheerSchedules"
  >
> {
  const [classData, cheerData] = await Promise.all([
    fetchClassWorkspaceData(),
    fetchCheerWorkspaceData(),
  ])

  return {
    classBilling: classData.classBilling,
    cheerBilling: cheerData.cheerBilling,
    scheduleSeasons: classData.scheduleSeasons,
    classSchedules: classData.classSchedules,
    cheerSchedules: cheerData.cheerSchedules,
  }
}

export async function getAdminEnrollmentsData(): Promise<
  Pick<AdminDashboardData,
    "allEnrollments" | "cheerEnrollments" | "enrollmentAthletes" | "classSchedules" | "cheerBilling"
  >
> {
  const [parents, athletes, classData, cheerData, classEnds, cheerEnds] = await Promise.all([
    fetchParents(),
    fetchAthletes(),
    fetchClassWorkspaceData(),
    fetchCheerWorkspaceData(),
    fetchScheduledEnds("class"),
    fetchScheduledEnds("cheer"),
  ])

  return {
    allEnrollments: applyScheduledEnds(classData.enrollments, classEnds),
    cheerEnrollments: applyScheduledEnds(
      buildCheerEnrollments(
        cheerData.cheerEnrollmentRows,
        athletes,
        new Map(parents.map((parent) => [String(parent.parent_id), parent])),
        cheerData.cheerTeamNameById,
        cheerData.cheerSchedules
      ),
      cheerEnds
    ),
    enrollmentAthletes: buildAdminEnrollmentAthleteOptions(athletes),
    classSchedules: classData.classSchedules,
    cheerBilling: cheerData.cheerBilling,
  }
}

/** Every cheer enrollment with its athlete, family, and team names. */
export async function getAdminCheerEnrollments() {
  const [parents, athletes, cheerData] = await Promise.all([
    fetchParents(),
    fetchAthletes(),
    fetchCheerWorkspaceData(),
  ])

  return buildCheerEnrollments(
    cheerData.cheerEnrollmentRows,
    athletes,
    new Map(parents.map((parent) => [String(parent.parent_id), parent])),
    cheerData.cheerTeamNameById,
    cheerData.cheerSchedules
  )
}

export async function getClassSessionReviewData(): Promise<ClassSessionDisplayRecord[]> {
  const [classData, sessionRows, attendanceRows] = await Promise.all([
    fetchClassWorkspaceData(),
    fetchClassSessionRows(),
    fetchClassSessionAttendanceRows(),
  ])

  return buildClassSessionRows({
    sessionRows,
    schedules: classData.classSchedules,
    classNameById: classData.classNameById,
    enrollments: classData.enrollments,
    attendanceRows,
  })
}

function toReportedAbsence(report: AbsenceReport): ReportedAbsence {
  return { status: report.status, reason: report.reason, note: formatAbsenceNote(report) }
}

/**
 * Sessions for the staff review pages, with parent-reported absences attached.
 * Pass a coach scope to limit coaches to their assigned schedules.
 */
export async function getAdminSessionsData(
  { scope }: { scope?: CoachScope } = {}
): Promise<Pick<AdminDashboardData, "classSessions" | "cheerSessions">> {
  const [classSessions, teams, scheduleRows, sessionRows, classAbsences, cheerAbsences] = await Promise.all([
    getClassSessionReviewData(),
    fetchCheerTeams(),
    fetchCheerScheduleRows(),
    fetchCheerSessionRows(),
    fetchSessionAbsenceReports("class"),
    fetchSessionAbsenceReports("cheer"),
  ])
  const teamNameById = buildCheerTeamNameById(buildCheerBillingRows(teams))
  const cheerSessions = buildCheerSessionRows({
    sessionRows,
    schedules: buildCheerScheduleRows(scheduleRows, teamNameById),
    teamNameById,
  })
  const cheerAbsencesBySession = new Map<string, Record<string, ReportedAbsence>>()
  for (const report of cheerAbsences.values()) {
    const current = cheerAbsencesBySession.get(report.sessionId) ?? {}
    current[report.athleteId] = toReportedAbsence(report)
    cheerAbsencesBySession.set(report.sessionId, current)
  }

  return {
    classSessions: classSessions
      .filter((session) => !scope || scopeAllows(scope, "class", session.scheduleId))
      .map((session) => ({
        ...session,
        expectedAthletes: session.expectedAthletes.map((athlete) => {
          const report = classAbsences.get(absenceKey("class", session.sessionId, athlete.athleteId))
          return report ? { ...athlete, reportedAbsence: toReportedAbsence(report) } : athlete
        }),
      })),
    cheerSessions: cheerSessions
      .filter((session) => !scope || scopeAllows(scope, "cheer", session.scheduleId))
      .map((session) => {
        const reportedAbsences = cheerAbsencesBySession.get(session.sessionId)
        return reportedAbsences ? { ...session, reportedAbsences } : session
      }),
  }
}

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const [
    parents,
    athletes,
    classData,
    cheerData,
    classSessionRows,
    cheerSessionRows,
    classSessionAttendanceRows,
    timeClockReview,
  ] = await Promise.all([
    fetchParents(),
    fetchAthletes(),
    fetchClassWorkspaceData(),
    fetchCheerWorkspaceData(),
    fetchClassSessionRows(),
    fetchCheerSessionRows(),
    fetchClassSessionAttendanceRows(),
    getAdminTimeClockReviewData(),
  ])
  const { enrollments, classBilling, classNameById, scheduleSeasons, classSchedules } = classData
  const { cheerEnrollmentRows, cheerBilling, cheerTeamNameById, cheerSchedules } = cheerData
  const parentById = new Map(
    parents.map((parent) => [String(parent.parent_id), parent])
  )
  const cheerEnrollments = buildCheerEnrollments(
    cheerEnrollmentRows,
    athletes,
    parentById,
    cheerTeamNameById,
    cheerSchedules
  )
  const enrollmentStatusRecords: EnrollmentStatusRecord[] = [
    ...enrollments,
    ...cheerEnrollments,
  ]
  const classSessions = buildClassSessionRows({
    sessionRows: classSessionRows,
    schedules: classSchedules,
    classNameById,
    enrollments,
    attendanceRows: classSessionAttendanceRows,
  })
  const cheerSessions = buildCheerSessionRows({
    sessionRows: cheerSessionRows,
    schedules: cheerSchedules,
    teamNameById: cheerTeamNameById,
  })
  // From the subscriptions Stripe is billing, including discounts (cached).
  const mrrCents = await getRecurringRevenueEstimate()
    .then((estimate) => estimate.netMonthlyCents)
    .catch((error) => {
      console.error("Unable to estimate Stripe monthly recurring revenue.", error)
      return null
    })

  return {
    reportingGeneratedAt: new Date().toISOString(),
    metrics: buildMetrics(parents, enrollments, mrrCents),
    reviewQueue: buildReviewQueueAction(enrollmentStatusRecords),
    actionItems: buildActionItems(enrollments, cheerEnrollments, classBilling, cheerBilling),
    allEnrollments: enrollments,
    cheerEnrollments,
    enrollmentAthletes: buildAdminEnrollmentAthleteOptions(athletes),
    reportingParents: buildReportingParents(parents),
    reportingAthletes: buildReportingAthletes(athletes, parentById),
    classBilling,
    cheerBilling,
    scheduleSeasons,
    classSchedules,
    cheerSchedules,
    classSessions,
    cheerSessions,
    timeClockReview,
    statusBreakdown: buildStatusBreakdown(enrollmentStatusRecords),
    enrollmentTrend: buildEnrollmentTrend(enrollments, cheerEnrollments),
    programBreakdown: buildProgramBreakdown(enrollments, cheerEnrollments),
  }
}

export async function getAdminReportingData(): Promise<AdminReportingData> {
  requireAdminSession(await getAccountSession())
  const data = await getAdminDashboardData()

  return {
    reportingGeneratedAt: data.reportingGeneratedAt,
    metrics: data.metrics,
    allEnrollments: data.allEnrollments,
    cheerEnrollments: data.cheerEnrollments,
    reportingParents: data.reportingParents,
    reportingAthletes: data.reportingAthletes,
    classBilling: data.classBilling,
    cheerBilling: data.cheerBilling,
    scheduleSeasons: data.scheduleSeasons,
    classSchedules: data.classSchedules,
    cheerSchedules: data.cheerSchedules,
    classSessions: data.classSessions,
    cheerSessions: data.cheerSessions,
    timeClockReview: data.timeClockReview,
    statusBreakdown: data.statusBreakdown,
    enrollmentTrend: data.enrollmentTrend,
    programBreakdown: data.programBreakdown,
  }
}
