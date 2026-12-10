import "server-only"

import { getDateKey, getDateKeyInTimeZone, parseDateKeyParts } from "@/lib/date_keys"
import { normalizeProgramType } from "@/lib/programs"
import { getWeekdaySortIndex, normalizeDay } from "@/lib/scheduling"
import type { AdminEnrollmentAthleteOption, AdminReportingAthlete, AdminReportingParent, AthleteRecord, CheerBillingRecord, CheerScheduleDisplayRecord, CheerSessionDisplayRecord, CheerTeamRecord, ClassBillingRecord, ClassOption, ClassRecord, ClassScheduleDisplayRecord, ClassSessionDisplayRecord, ClassSessionExpectedAthlete, EnrollmentDisplayRecord, ParentRecord, ScheduleSeasonRecord } from "@/lib/account/types"
import { firstRelation, formatScheduleLabel, formatSeason, getClassFallbackName, normalizeSeason, resolveBillingDay, rosterEnrollmentStatuses, seasonOrder, toId, type CheerScheduleRow, type CheerSessionRow, type ClassScheduleRow, type ClassSessionAttendanceRow, type ClassSessionRow, type ScheduleSeasonRow } from "@/lib/account/data/shared"

export function buildReportingParents(
  parents: ParentRecord[]
): AdminReportingParent[] {
  return parents
    .map((parent) => {
      const balance = Number(parent.balance)

      return {
        parentId: String(parent.parent_id),
        parentName:
          [parent.first_name, parent.last_name].filter(Boolean).join(" ") ||
          `Parent #${parent.parent_id}`,
        email: parent.email ?? null,
        phone: parent.phone ?? null,
        address: parent.address ?? null,
        city: parent.city ?? null,
        state: parent.state ?? null,
        zipCode: parent.zip_code ?? null,
        balance:
          parent.balance !== null &&
          parent.balance !== undefined &&
          Number.isFinite(balance)
            ? balance
            : null,
        stripeCustomerId: parent.stripe_customer_id ?? null,
      }
    })
    .sort((first, second) => first.parentName.localeCompare(second.parentName))
}

export function buildReportingAthletes(
  athletes: AthleteRecord[],
  parentById: Map<string, ParentRecord>
): AdminReportingAthlete[] {
  return athletes
    .map((athlete) => {
      const relatedParent = firstRelation(athlete.Parents)
      const parentId = toId(athlete.parent_id ?? relatedParent?.parent_id)
      const parent =
        (parentId ? parentById.get(parentId) : null) ?? relatedParent ?? null

      return {
        athleteId: String(athlete.athlete_id),
        athleteName:
          [athlete.first_name, athlete.last_name]
            .filter(Boolean)
            .join(" ") || `Athlete #${athlete.athlete_id}`,
        dateOfBirth: athlete.dob ?? null,
        phone: athlete.phone ?? null,
        shirtSize: athlete.shirt_size ?? null,
        parentId,
        parentName:
          [parent?.first_name, parent?.last_name]
            .filter(Boolean)
            .join(" ") || "No parent linked",
        parentEmail: parent?.email ?? null,
        parentPhone: parent?.phone ?? null,
      }
    })
    .sort((first, second) => first.athleteName.localeCompare(second.athleteName))
}

export function buildAdminEnrollmentAthleteOptions(
  athletes: AthleteRecord[]
): AdminEnrollmentAthleteOption[] {
  return athletes
    .map((athlete) => {
      const parent = firstRelation(athlete.Parents)
      const athleteName = [athlete.first_name, athlete.last_name]
        .filter(Boolean)
        .join(" ")
      const parentName = [parent?.first_name, parent?.last_name]
        .filter(Boolean)
        .join(" ")

      return {
        athleteId: String(athlete.athlete_id),
        athleteName: athleteName || `Athlete #${athlete.athlete_id}`,
        parentId: toId(athlete.parent_id ?? parent?.parent_id),
        parentName: parentName || "No parent linked",
        parentEmail: parent?.email ?? null,
      }
    })
    .sort((first, second) =>
      first.athleteName.localeCompare(second.athleteName)
    )
}

export function buildClassBillingRows(classes: ClassRecord[]) {
  return classes.map<ClassBillingRecord>((classRecord) => {
    const billingDay = resolveBillingDay(classRecord)
    const programType = normalizeProgramType(
      classRecord.program_type ?? classRecord.type ?? null
    )

    return {
      classId: String(classRecord.class_id),
      className:
        classRecord.class_name ?? getClassFallbackName(classRecord.class_id),
      classDescription: classRecord.class_description ?? null,
      classType: classRecord.type ?? null,
      programType,
      billingDay,
      stripePriceId: classRecord.stripe_price_id ?? null,
      createdAt: classRecord.created_at ?? null,
    }
  })
}

export function buildCheerBillingRows(teams: CheerTeamRecord[]) {
  return teams.map<CheerBillingRecord>((teamRecord) => {
    const programType =
      normalizeProgramType(teamRecord.program_type ?? teamRecord.type ?? null) ??
      "competitive_cheer"

    return {
      teamId: String(teamRecord.team_id),
      teamName: teamRecord.team_name ?? `Team #${teamRecord.team_id}`,
      teamType: teamRecord.type ?? null,
      teamDescription: teamRecord.description ?? null,
      programType,
      billingDay: "1/15",
      tuitionPriceId: teamRecord.tuition_price_id ?? null,
      feePriceId: teamRecord.fee_price_id ?? null,
      createdAt: teamRecord.created_at ?? null,
    }
  })
}

export function buildClassOptions(
  classes: ClassRecord[],
  scheduleRows: ClassScheduleRow[]
): ClassOption[] {
  return buildClassBillingRows(classes).map<ClassOption>((classRecord) => {
    const schedules = scheduleRows
      .filter(
        (row) =>
          toId(row.class_id) === classRecord.classId && (row.is_active ?? true)
      )
      .map((row) => ({
        scheduleId: String(row.schedule_id),
        scheduleLabel: formatScheduleLabel(
          row.day_of_week,
          row.start_time,
          row.end_time
        ),
      }))

    return {
      classId: classRecord.classId,
      className: classRecord.className,
      classType: classRecord.classType,
      programType: classRecord.programType,
      billingDay: classRecord.billingDay,
      scheduleSummary: schedules.length
        ? schedules.map((schedule) => schedule.scheduleLabel).join(", ")
        : null,
      schedules,
      stripePriceId: classRecord.stripePriceId,
    }
  })
}

export function buildClassNameById(classBilling: ClassBillingRecord[]) {
  return new Map(classBilling.map((classRecord) => [
    classRecord.classId,
    classRecord.className,
  ]))
}

export function buildScheduleSeasonRows(
  seasonRows: ScheduleSeasonRow[]
): ScheduleSeasonRecord[] {
  return seasonRows
    .map<ScheduleSeasonRecord>((row) => ({
      seasonId: String(row.season_id),
      season: formatSeason(row.season),
      isActive: row.is_active ?? false,
    }))
    .sort((first, second) => {
      const firstOrder = seasonOrder.indexOf(normalizeSeason(first.season))
      const secondOrder = seasonOrder.indexOf(normalizeSeason(second.season))
      const seasonComparison =
        (firstOrder === -1 ? seasonOrder.length : firstOrder) -
        (secondOrder === -1 ? seasonOrder.length : secondOrder)

      if (seasonComparison !== 0) {
        return seasonComparison
      }

      return first.season.localeCompare(second.season)
    })
}

export function filterActiveSeasonScheduleRows(
  scheduleRows: ClassScheduleRow[],
  scheduleSeasons: ScheduleSeasonRecord[]
) {
  const activeSeasonIds = new Set(
    scheduleSeasons
      .filter((scheduleSeason) => scheduleSeason.isActive)
      .map((scheduleSeason) => scheduleSeason.seasonId)
  )

  if (!activeSeasonIds.size) {
    return []
  }

  return scheduleRows.filter((row) => {
    const seasonId = toId(row.season_id)

    return Boolean(seasonId && activeSeasonIds.has(seasonId))
  })
}

export function buildCheerTeamNameById(cheerBilling: CheerBillingRecord[]) {
  return new Map(
    cheerBilling.map((teamRecord) => [
      teamRecord.teamId,
      teamRecord.teamName,
    ])
  )
}

export function buildEnrollmentCountBySchedule(
  enrollments: EnrollmentDisplayRecord[]
) {
  const athleteIdsBySchedule = new Map<string, Set<string>>()

  enrollments.forEach((enrollment) => {
    const scheduleId = enrollment.scheduleId

    if (
      !scheduleId ||
      !rosterEnrollmentStatuses.has(enrollment.status.toLowerCase())
    ) {
      return
    }

    const athleteIds = athleteIdsBySchedule.get(scheduleId) ?? new Set<string>()
    athleteIds.add(enrollment.athleteId ?? enrollment.enrollmentId)
    athleteIdsBySchedule.set(scheduleId, athleteIds)
  })

  return new Map(
    Array.from(athleteIdsBySchedule.entries()).map(([scheduleId, athleteIds]) => [
      scheduleId,
      athleteIds.size,
    ])
  )
}

export function buildAthleteNamesBySchedule(
  enrollments: EnrollmentDisplayRecord[]
) {
  const athletesBySchedule = new Map<string, Map<string, string>>()

  enrollments.forEach((enrollment) => {
    const scheduleId = enrollment.scheduleId

    if (
      !scheduleId ||
      !rosterEnrollmentStatuses.has(enrollment.status.toLowerCase())
    ) {
      return
    }

    const athletes =
      athletesBySchedule.get(scheduleId) ?? new Map<string, string>()
    athletes.set(
      enrollment.athleteId ?? enrollment.enrollmentId,
      enrollment.athleteName
    )
    athletesBySchedule.set(scheduleId, athletes)
  })

  return new Map(
    Array.from(athletesBySchedule.entries()).map(([scheduleId, athletes]) => [
      scheduleId,
      Array.from(athletes.values()).sort((first, second) =>
        first.localeCompare(second)
      ),
    ])
  )
}

export function buildClassScheduleRows(
  scheduleRows: ClassScheduleRow[],
  classNameById: Map<string, string>,
  scheduleSeasonById: Map<string, ScheduleSeasonRecord>,
  enrollmentCountBySchedule: Map<string, number>,
  athleteNamesBySchedule: Map<string, string[]>
): ClassScheduleDisplayRecord[] {
  return scheduleRows
    .map((row) => {
      const classId = toId(row.class_id)
      const seasonId = toId(row.season_id)
      const scheduleSeason = seasonId ? scheduleSeasonById.get(seasonId) : null
      const dayOfWeek = normalizeDay(row.day_of_week)
      const scheduleId = String(row.schedule_id)

      return {
        scheduleId,
        classId,
        className:
          (classId ? classNameById.get(classId) : null) ??
          getClassFallbackName(classId),
        seasonId,
        season: scheduleSeason?.season ?? null,
        seasonIsActive: scheduleSeason?.isActive ?? false,
        dayOfWeek,
        startTime: row.start_time ?? null,
        endTime: row.end_time ?? null,
        isActive: row.is_active ?? true,
        enrollmentCount: enrollmentCountBySchedule.get(scheduleId) ?? 0,
        athleteNames: athleteNamesBySchedule.get(scheduleId) ?? [],
        createdAt: row.created_at ?? null,
        scheduleLabel: formatScheduleLabel(
          dayOfWeek,
          row.start_time,
          row.end_time
        ),
        capacity: row.capacity ?? null,
      }
    })
    .sort((first, second) => {
      const dayComparison =
        getWeekdaySortIndex(first.dayOfWeek) -
        getWeekdaySortIndex(second.dayOfWeek)

      if (dayComparison !== 0) {
        return dayComparison
      }

      return (first.startTime ?? "").localeCompare(second.startTime ?? "")
    })
}

export function buildCheerScheduleRows(
  scheduleRows: CheerScheduleRow[],
  teamNameById: Map<string, string>,
  enrollmentCountBySchedule: Map<string, number> = new Map()
): CheerScheduleDisplayRecord[] {
  return scheduleRows
    .map((row) => {
      const teamId = toId(row.team_id)
      const dayOfWeek = normalizeDay(row.day_of_week)
      const scheduleId = String(row.schedule_id)

      return {
        scheduleId,
        teamId,
        teamName:
          (teamId ? teamNameById.get(teamId) : null) ??
          (teamId ? `Team #${teamId}` : "Unassigned team"),
        dayOfWeek,
        startTime: row.start_time ?? null,
        endTime: row.end_time ?? null,
        isActive: row.is_active ?? true,
        enrollmentCount: enrollmentCountBySchedule.get(scheduleId) ?? 0,
        createdAt: row.created_at ?? null,
        scheduleLabel: formatScheduleLabel(
          dayOfWeek,
          row.start_time,
          row.end_time
        ),
      }
    })
    .sort((first, second) => {
      const dayComparison =
        getWeekdaySortIndex(first.dayOfWeek) -
        getWeekdaySortIndex(second.dayOfWeek)

      if (dayComparison !== 0) {
        return dayComparison
      }

      return (first.startTime ?? "").localeCompare(second.startTime ?? "")
    })
}

export function sortSessionAthletes(athletes: ClassSessionExpectedAthlete[]) {
  return athletes.sort((first, second) => {
    const nameComparison = first.athleteName.localeCompare(second.athleteName)

    if (nameComparison !== 0) {
      return nameComparison
    }

    const scheduleComparison = (first.scheduleLabel ?? "").localeCompare(
      second.scheduleLabel ?? ""
    )

    if (scheduleComparison !== 0) {
      return scheduleComparison
    }

    return first.enrollmentId.localeCompare(second.enrollmentId)
  })
}

export function getOrganizationDateKey(value: string | null) {
  if (!value) {
    return ""
  }

  if (parseDateKeyParts(value)) {
    return value
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? "" : getDateKeyInTimeZone(date)
}

export function buildClassSessionRosterIndexes(enrollments: EnrollmentDisplayRecord[]) {
  const expectedByScheduleId = new Map<string, ClassSessionExpectedAthlete[]>()
  const rosterByClassId = new Map<string, ClassSessionExpectedAthlete[]>()
  const athleteCreatedDateByEnrollmentId = new Map<string, string>()

  enrollments.forEach((enrollment) => {
    const scheduleId = enrollment.scheduleId
    const classId = enrollment.classId

    if (
      !classId ||
      !rosterEnrollmentStatuses.has(enrollment.status.toLowerCase())
    ) {
      return
    }

    const athlete: ClassSessionExpectedAthlete = {
      athleteId: enrollment.athleteId ?? "unknown",
      athleteName: enrollment.athleteName,
      enrollmentId: enrollment.enrollmentId,
      enrollmentStatus: enrollment.status,
      scheduleId,
      scheduleLabel: enrollment.scheduleLabel,
      parentName: enrollment.parentName,
      parentPhone: enrollment.parentPhone,
      parentEmail: enrollment.parentEmail,
      isMakeup: false,
      attendanceStatus: null,
      attendanceNotes: null,
      attendanceReviewedAt: null,
      attendanceReviewedBy: null,
    }

    athleteCreatedDateByEnrollmentId.set(
      enrollment.enrollmentId,
      getOrganizationDateKey(enrollment.athleteCreatedAt)
    )
    const classRoster = rosterByClassId.get(classId) ?? []
    classRoster.push(athlete)
    rosterByClassId.set(classId, classRoster)

    if (scheduleId) {
      const scheduleRoster = expectedByScheduleId.get(scheduleId) ?? []
      scheduleRoster.push(athlete)
      expectedByScheduleId.set(scheduleId, scheduleRoster)
    }
  })

  expectedByScheduleId.forEach((athletes) => sortSessionAthletes(athletes))
  rosterByClassId.forEach((athletes) => sortSessionAthletes(athletes))

  return {
    expectedByScheduleId,
    rosterByClassId,
    athleteCreatedDateByEnrollmentId,
  }
}

export function getAttendanceKey(sessionId: string, enrollmentId: string) {
  return `${sessionId}:${enrollmentId}`
}

export function buildAttendanceBySessionEnrollment(
  attendanceRows: ClassSessionAttendanceRow[]
) {
  const attendanceByKey = new Map<string, ClassSessionAttendanceRow>()

  attendanceRows.forEach((row) => {
    const sessionId = toId(row.session_id)
    const enrollmentId = toId(row.enrollment_id)

    if (!sessionId || !enrollmentId) {
      return
    }

    attendanceByKey.set(getAttendanceKey(sessionId, enrollmentId), row)
  })

  return attendanceByKey
}

export function applyAttendanceToSessionAthlete(
  athlete: ClassSessionExpectedAthlete,
  attendance: ClassSessionAttendanceRow | undefined,
  isMakeup = false
): ClassSessionExpectedAthlete {
  return {
    ...athlete,
    isMakeup: isMakeup || attendance?.is_makeup === true,
    attendanceStatus: attendance?.attendance_status ?? null,
    attendanceNotes: attendance?.notes ?? null,
    attendanceReviewedAt: attendance?.reviewed_at ?? null,
    attendanceReviewedBy: attendance?.reviewed_by ?? null,
  }
}

export function buildClassSessionRows({
  sessionRows,
  schedules,
  classNameById,
  enrollments,
  attendanceRows,
}: {
  sessionRows: ClassSessionRow[]
  schedules: ClassScheduleDisplayRecord[]
  classNameById: Map<string, string>
  enrollments: EnrollmentDisplayRecord[]
  attendanceRows: ClassSessionAttendanceRow[]
}): ClassSessionDisplayRecord[] {
  const scheduleById = new Map(
    schedules.map((classSchedule) => [
      classSchedule.scheduleId,
      classSchedule,
    ])
  )
  const { expectedByScheduleId, rosterByClassId, athleteCreatedDateByEnrollmentId } =
    buildClassSessionRosterIndexes(enrollments)
  const attendanceByKey = buildAttendanceBySessionEnrollment(attendanceRows)
  const enrollmentById = new Map(enrollments.map((enrollment) => [enrollment.enrollmentId, enrollment]))
  const attendanceBySession = new Map<string, ClassSessionAttendanceRow[]>()
  attendanceRows.forEach((record) => {
    const key = toId(record.session_id)
    if (!key) return
    const rows = attendanceBySession.get(key) ?? []
    rows.push(record)
    attendanceBySession.set(key, rows)
  })

  return sessionRows.map((row) => {
    const scheduleId = toId(row.schedule_id)
    const classSchedule = scheduleId ? scheduleById.get(scheduleId) : null
    const classId = toId(row.class_id) ?? classSchedule?.classId ?? null
    const sessionId = String(row.session_id)
    const sessionDate = getDateKey(row.date)
    const isEligibleForSession = (athlete: ClassSessionExpectedAthlete) => {
      const createdDate = athleteCreatedDateByEnrollmentId.get(
        athlete.enrollmentId
      )

      // Compare calendar dates so athletes created on the session day are eligible.
      return !sessionDate || !createdDate || createdDate <= sessionDate
    }
    const scheduledAthletes = (
      scheduleId ? expectedByScheduleId.get(scheduleId) ?? [] : []
    ).filter(isEligibleForSession)
    const scheduledEnrollmentIds = new Set(
      scheduledAthletes.map((athlete) => athlete.enrollmentId)
    )
    const expectedAthletes = scheduledAthletes.map((athlete) =>
      applyAttendanceToSessionAthlete(
        athlete,
        attendanceByKey.get(getAttendanceKey(sessionId, athlete.enrollmentId))
      )
    )
    const displayedEnrollmentIds = new Set(
      expectedAthletes.map((athlete) => athlete.enrollmentId)
    )
    const classRoster = (
      classId ? rosterByClassId.get(classId) ?? [] : []
    ).filter(isEligibleForSession)
    const makeupAthletes = classRoster.flatMap((athlete) => {
      if (scheduledEnrollmentIds.has(athlete.enrollmentId)) {
        return []
      }

      const attendance = attendanceByKey.get(
        getAttendanceKey(sessionId, athlete.enrollmentId)
      )

      if (!attendance) {
        return []
      }

      displayedEnrollmentIds.add(athlete.enrollmentId)

      return [applyAttendanceToSessionAthlete(athlete, attendance, true)]
    })
    const makeupAthleteOptions = classRoster
      .filter((athlete) => !displayedEnrollmentIds.has(athlete.enrollmentId))
      .map((athlete) => ({
        ...athlete,
        isMakeup: true,
      }))
    // A saved attendance record must survive cancellation or a schedule transfer
    // so staff can still review and correct the original session.
    const historicalAthletes = (attendanceBySession.get(sessionId) ?? []).flatMap((record) => {
      const enrollmentId = toId(record.enrollment_id)
      if (!enrollmentId || displayedEnrollmentIds.has(enrollmentId)) return []
      const enrollment = enrollmentById.get(enrollmentId)
      if (!enrollment) return []
      const createdDate = getOrganizationDateKey(enrollment.athleteCreatedAt)
      if (sessionDate && createdDate && createdDate > sessionDate) return []
      return [applyAttendanceToSessionAthlete({
        athleteId: enrollment.athleteId ?? "unknown", athleteName: enrollment.athleteName,
        enrollmentId, enrollmentStatus: enrollment.status, scheduleId: enrollment.scheduleId,
        scheduleLabel: enrollment.scheduleLabel, parentName: enrollment.parentName,
        parentPhone: enrollment.parentPhone, parentEmail: enrollment.parentEmail,
        isMakeup: false, attendanceStatus: null, attendanceNotes: null,
        attendanceReviewedAt: null, attendanceReviewedBy: null,
      }, record, record.is_makeup === true)]
    })

    return {
      sessionId,
      classId,
      className:
        (classId ? classNameById.get(classId) : null) ??
        classSchedule?.className ??
        getClassFallbackName(classId),
      scheduleId,
      scheduleLabel: classSchedule?.scheduleLabel ?? null,
      sessionDate: row.date ?? null,
      startsAt: row.starts_at ?? null,
      endsAt: row.ends_at ?? null,
      status: row.status ?? "scheduled",
      type: row.type ?? null,
      expectedAthletes: [...expectedAthletes, ...makeupAthletes, ...historicalAthletes],
      makeupAthleteOptions,
    }
  })
}

export function buildCheerSessionRows({
  sessionRows,
  schedules,
  teamNameById,
}: {
  sessionRows: CheerSessionRow[]
  schedules: CheerScheduleDisplayRecord[]
  teamNameById: Map<string, string>
}): CheerSessionDisplayRecord[] {
  const scheduleById = new Map(
    schedules.map((cheerSchedule) => [
      cheerSchedule.scheduleId,
      cheerSchedule,
    ])
  )

  return sessionRows.map((row) => {
    const scheduleId = toId(row.schedule_id)
    const cheerSchedule = scheduleId ? scheduleById.get(scheduleId) : null
    const teamId = toId(row.team_id) ?? cheerSchedule?.teamId ?? null

    return {
      sessionId: String(row.session_id),
      teamId,
      teamName:
        (teamId ? teamNameById.get(teamId) : null) ??
        cheerSchedule?.teamName ??
        (teamId ? `Team #${teamId}` : "Unassigned team"),
      scheduleId,
      scheduleLabel: cheerSchedule?.scheduleLabel ?? null,
      sessionDate: row.date ?? null,
      startsAt: row.starts_at ?? cheerSchedule?.startTime ?? null,
      endsAt: row.ends_at ?? cheerSchedule?.endTime ?? null,
      status: row.status ?? "scheduled",
      type: row.type ?? null,
    }
  })
}
