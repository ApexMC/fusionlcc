"use client"

import { deleteClassSchedule, saveClassSchedule } from "@/app/actions/class-schedules"
import { ScheduleManager } from "@/components/account/admin/schedules/schedule_manager"
import { toClassScheduleRow } from "@/components/account/admin/schedules/schedule_rows"
import { SeasonPicker } from "@/components/account/admin/schedules/season_picker"
import type { ScheduleCoaching } from "@/components/account/admin/schedules/use_schedule_coaches"
import type {
  ClassBillingRecord,
  ClassScheduleDisplayRecord,
  ScheduleSeasonRecord,
} from "@/lib/account/types"

export function ClassScheduleManager({
  schedules,
  seasons,
  classes,
  coaching,
  seasonId,
  onSeasonChange,
  query,
  onQueryChange,
}: {
  schedules: ClassScheduleDisplayRecord[]
  seasons: ScheduleSeasonRecord[]
  classes: ClassBillingRecord[]
  coaching: ScheduleCoaching
  /** The season being shown, or null for the active one. */
  seasonId: string | null
  onSeasonChange: (seasonId: string) => void
  query: string
  onQueryChange: (query: string) => void
}) {
  const season =
    seasons.find((option) => option.seasonId === seasonId) ??
    seasons.find((option) => option.isActive) ??
    seasons[0] ??
    null
  const rows = schedules
    .filter((schedule) => !season || schedule.seasonId === season.seasonId)
    .map((schedule) =>
      toClassScheduleRow(schedule, coaching.coachesFor("class", schedule.scheduleId))
    )

  return (
    <ScheduleManager
      kind="class"
      heading={season ? `${season.season} schedule` : "Class times"}
      emptyMessage={`No schedules are set for ${season?.season ?? "this season"}.`}
      rows={rows}
      programs={classes.map((record) => ({ value: record.classId, label: record.className }))}
      seasonName={season?.season}
      canAdd={Boolean(classes.length && season)}
      coaching={coaching}
      query={query}
      onQueryChange={onQueryChange}
      seasonPicker={
        <SeasonPicker
          seasons={seasons}
          selected={season}
          countFor={(id) => schedules.filter((schedule) => schedule.seasonId === id).length}
          onSelect={onSeasonChange}
        />
      }
      save={({ programId, ...draft }, row) =>
        saveClassSchedule({
          ...draft,
          scheduleId: row?.scheduleId,
          classId: programId,
          seasonId: season?.seasonId ?? "",
        })
      }
      remove={(row) => deleteClassSchedule(row.scheduleId)}
    />
  )
}
