import type {
  CheerScheduleDisplayRecord,
  ClassScheduleDisplayRecord,
} from "@/lib/account/types"
import { normalizeLocalTime } from "@/lib/local_time"
import { matchesSearchQuery } from "@/lib/search-text"

export type ScheduleKind = "class" | "cheer"

export type ScheduleCoach = {
  userId: string
  name: string
  /** Still on the schedule, but can no longer sign in. */
  archived: boolean
}

/** One line of the schedules page, the same shape for classes and cheer. */
export type ScheduleRow = {
  scheduleId: string
  /** The class or cheer team. */
  programId: string | null
  programName: string
  dayOfWeek: string
  startTime: string | null
  endTime: string | null
  scheduleLabel: string
  isActive: boolean
  coaches: ScheduleCoach[]
  /** Null for cheer, where athletes belong to the team instead of a time. */
  roster: {
    athleteNames: string[]
    enrolled: number
    /** Null for no limit. */
    capacity: number | null
    waitlisted: number
  } | null
}

/** The fields staff can change, as form values. */
export type ScheduleDraft = {
  programId: string
  dayOfWeek: string
  startTime: string
  endTime: string
  isActive: boolean
  /** Empty for no limit. Classes only. */
  capacity: string
}

export function toClassScheduleRow(
  schedule: ClassScheduleDisplayRecord,
  coaches: ScheduleCoach[]
): ScheduleRow {
  return {
    scheduleId: schedule.scheduleId,
    programId: schedule.classId,
    programName: schedule.className,
    dayOfWeek: schedule.dayOfWeek,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    scheduleLabel: schedule.scheduleLabel,
    isActive: schedule.isActive,
    coaches,
    roster: {
      athleteNames: schedule.athleteNames,
      enrolled: schedule.enrollmentCount,
      capacity: schedule.capacity ?? null,
      waitlisted: schedule.waitlistCount ?? 0,
    },
  }
}

export function toCheerScheduleRow(
  schedule: CheerScheduleDisplayRecord,
  coaches: ScheduleCoach[]
): ScheduleRow {
  return {
    scheduleId: schedule.scheduleId,
    programId: schedule.teamId,
    programName: schedule.teamName,
    dayOfWeek: schedule.dayOfWeek,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    scheduleLabel: schedule.scheduleLabel,
    isActive: schedule.isActive,
    coaches,
    roster: null,
  }
}

export function toScheduleDraft(row: ScheduleRow): ScheduleDraft {
  return {
    programId: row.programId ?? "",
    dayOfWeek: row.dayOfWeek || "monday",
    startTime: normalizeLocalTime(row.startTime) ?? "",
    endTime: normalizeLocalTime(row.endTime) ?? "",
    isActive: row.isActive,
    capacity: row.roster?.capacity ? String(row.roster.capacity) : "",
  }
}

export function isFull({ roster }: ScheduleRow) {
  return Boolean(roster?.capacity && roster.enrolled >= roster.capacity)
}

/** Running, but with no one who can sign in and take attendance for it. */
export function needsCoach({ isActive, coaches }: Pick<ScheduleRow, "isActive" | "coaches">) {
  return isActive && !coaches.some((coach) => !coach.archived)
}

export function matchesRowSearch(row: ScheduleRow, query: string) {
  return matchesSearchQuery(
    [
      row.programName,
      row.scheduleLabel,
      ...row.coaches.map((coach) => coach.name),
      ...(row.roster?.athleteNames ?? []),
    ].join(" "),
    query
  )
}
