import "server-only"

import { fetchScheduleCoachAssignments, type AssignmentProgram } from "@/lib/account/coach-assignments"
import {
  fetchCheerScheduleRows,
  fetchCheerTeams,
  fetchClasses,
  fetchClassScheduleRows,
  fetchScheduleSeasons,
} from "@/lib/account/data/fetchers"
import { formatScheduleLabel, formatSeason, toId } from "@/lib/account/data/shared"

export type AssignableSchedule = {
  program: AssignmentProgram
  scheduleId: string
  name: string
  timeLabel: string
  seasonLabel: string | null
  isActive: boolean
  coachUserIds: string[]
}

/** Active class and cheer schedules with the coaches assigned to each. */
export async function getScheduleAssignmentData() {
  const [assignmentData, classRows, cheerRows, classes, teams, seasons] = await Promise.all([
    fetchScheduleCoachAssignments(),
    fetchClassScheduleRows(),
    fetchCheerScheduleRows(),
    fetchClasses(),
    fetchCheerTeams(),
    fetchScheduleSeasons(),
  ])
  const classNames = new Map(classes.map((record) => [toId(record.class_id), record.class_name ?? "Class"]))
  const teamNames = new Map(teams.map((record) => [toId(record.team_id), record.team_name ?? "Cheer team"]))
  const seasonNames = new Map(seasons.map((season) => [toId(season.season_id), formatSeason(season.season)]))
  const coachesBySchedule = new Map<string, string[]>()

  for (const assignment of assignmentData.assignments) {
    const key = `${assignment.program}:${assignment.scheduleId}`
    coachesBySchedule.set(key, [...(coachesBySchedule.get(key) ?? []), assignment.coachUserId])
  }

  const schedules: AssignableSchedule[] = [
    ...classRows.map((row) => {
      const scheduleId = String(row.schedule_id)
      return {
        program: "class" as const,
        scheduleId,
        name: classNames.get(toId(row.class_id)) ?? "Class",
        timeLabel: formatScheduleLabel(row.day_of_week, row.start_time, row.end_time),
        seasonLabel: row.season_id ? seasonNames.get(toId(row.season_id)) ?? null : null,
        isActive: row.is_active !== false,
        coachUserIds: coachesBySchedule.get(`class:${scheduleId}`) ?? [],
      }
    }),
    ...cheerRows.map((row) => {
      const scheduleId = String(row.schedule_id)
      return {
        program: "cheer" as const,
        scheduleId,
        name: teamNames.get(toId(row.team_id)) ?? "Cheer team",
        timeLabel: formatScheduleLabel(row.day_of_week, row.start_time, row.end_time),
        seasonLabel: null,
        isActive: row.is_active !== false,
        coachUserIds: coachesBySchedule.get(`cheer:${scheduleId}`) ?? [],
      }
    }),
  ]

  return {
    available: assignmentData.available,
    schedules: schedules.sort(
      (first, second) =>
        Number(second.isActive) - Number(first.isActive) ||
        first.program.localeCompare(second.program) ||
        first.name.localeCompare(second.name) ||
        first.timeLabel.localeCompare(second.timeLabel)
    ),
  }
}
