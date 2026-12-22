import type {
  AdminEnrollmentAthleteOption,
  ClassScheduleDisplayRecord,
  EnrollmentDisplayRecord,
} from "@/lib/account/types"

export const statuses = ["all", "pending", "approved", "active", "denied", "canceled"] as const

/** Stripe sets "inactive" while a payment is overdue; staff can filter by it but not choose it. */
export const statusFilters = ["all", "pending", "approved", "active", "inactive", "denied", "canceled"] as const

export type StatusFilter = (typeof statusFilters)[number]

export const statusFilterOptions = statusFilters.map((option) => ({
  value: option,
  label: option === "all" ? "All statuses" : option === "inactive" ? "inactive (overdue)" : option,
}))

/** Statuses staff can set, plus the current one when only Stripe sets it. */
export function getStatusOptions(currentStatus: string) {
  const options: { value: string; label: string; disabled?: boolean }[] = statuses
    .filter((option) => option !== "all")
    .map((option) => ({ value: option, label: option }))

  return options.some((option) => option.value === currentStatus)
    ? options
    : [{ value: currentStatus, label: currentStatus, disabled: true }, ...options]
}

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
    status: "active",
  }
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

export function matchesSearch(enrollment: EnrollmentDisplayRecord, query: string) {
  const normalizedQuery = query.trim().toLowerCase()

  if (!normalizedQuery) {
    return true
  }

  return [
    enrollment.enrollmentId,
    enrollment.athleteName,
    enrollment.parentName,
    enrollment.parentPhone,
    enrollment.className,
    enrollment.scheduleLabel,
    enrollment.status,
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(normalizedQuery))
}
