import type {
  AdminEnrollmentAthleteOption,
  CheerBillingRecord,
  CheerEnrollmentDisplayRecord,
  ClassScheduleDisplayRecord,
  EnrollmentDisplayRecord,
} from "@/lib/account/types"

export const statuses = ["all", "pending", "approved", "active", "denied", "canceled"] as const

export type CreateEnrollmentDraft = {
  athleteId: string
  parentId: string | null
  scheduleId: string
  status: string
}

export type ReassignmentDraft = {
  classId: string
  scheduleId: string
  confirmed: boolean
}

export type ReassignmentClassOption = {
  classId: string
  className: string
}

export function getEnrollmentSchedules(schedules: ClassScheduleDisplayRecord[]) {
  return schedules.filter(
    (schedule) =>
      schedule.isActive && schedule.seasonIsActive && schedule.classId
  )
}

export function getReassignmentClassOptions(
  schedules: ClassScheduleDisplayRecord[]
): ReassignmentClassOption[] {
  const classNameById = new Map<string, string>()

  schedules.forEach((schedule) => {
    if (!schedule.classId || classNameById.has(schedule.classId)) {
      return
    }

    classNameById.set(schedule.classId, schedule.className)
  })

  return Array.from(classNameById.entries())
    .map(([classId, className]) => ({
      classId,
      className,
    }))
    .sort((first, second) => first.className.localeCompare(second.className))
}

export function getFirstScheduleForClass(
  schedules: ClassScheduleDisplayRecord[],
  classId: string,
  currentScheduleId?: string | null
) {
  return (
    schedules.find(
      (schedule) =>
        schedule.classId === classId &&
        schedule.scheduleId !== currentScheduleId
    ) ?? schedules.find((schedule) => schedule.classId === classId)
  )
}

export function getInitialReassignmentDraft(
  enrollment: EnrollmentDisplayRecord,
  schedules: ClassScheduleDisplayRecord[]
): ReassignmentDraft {
  const currentClassId = enrollment.classId ?? ""
  const selectedClassId =
    schedules.find((schedule) => schedule.classId === currentClassId)
      ?.classId ??
    schedules[0]?.classId ??
    ""
  const selectedSchedule = getFirstScheduleForClass(
    schedules,
    selectedClassId,
    enrollment.scheduleId
  )

  return {
    classId: selectedClassId,
    scheduleId: selectedSchedule?.scheduleId ?? "",
    confirmed: false,
  }
}

export function getCreateDraft(
  athletes: AdminEnrollmentAthleteOption[],
  schedules: ClassScheduleDisplayRecord[]
): CreateEnrollmentDraft {
  return {
    athleteId: athletes[0]?.athleteId ?? "",
    parentId: athletes[0]?.parentId ?? "",
    scheduleId: schedules[0]?.scheduleId ?? "",
    status: "approved",
  }
}

/** What a new enrollment's status means for payment. */
export const newEnrollmentStatusHints: Record<string, string> = {
  pending: "Waits in the review queue. The family cannot pay yet.",
  approved: "The family is asked to pay from their account.",
  active: "Skips payment. The family is never asked to pay.",
}

export function getAthleteParentId(
  athletes: AdminEnrollmentAthleteOption[],
  athleteId: string
) {
  return (
    athletes.find((athlete) => athlete.athleteId === athleteId)?.parentId ??
    null
  )
}

/** Teams a cheer enrollment can move to, by name. */
export function getCheerTeamOptions(teams: CheerBillingRecord[]) {
  return teams
    .map((team) => ({ value: team.teamId, label: team.teamName }))
    .sort((first, second) => first.label.localeCompare(second.label))
}

/** Suggests a team other than the current one, when there is one. */
export function getInitialCheerReassignmentTeamId(
  enrollment: CheerEnrollmentDisplayRecord,
  teams: CheerBillingRecord[]
) {
  return (
    teams.find((team) => team.teamId !== enrollment.teamId)?.teamId ??
    teams[0]?.teamId ??
    ""
  )
}
