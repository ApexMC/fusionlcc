"use client"

import { deleteCheerSchedule, saveCheerSchedule } from "@/app/actions/cheer-schedules"
import { ScheduleManager } from "@/components/account/admin/schedules/schedule_manager"
import { toCheerScheduleRow } from "@/components/account/admin/schedules/schedule_rows"
import type { ScheduleCoaching } from "@/components/account/admin/schedules/use_schedule_coaches"
import type { CheerBillingRecord, CheerScheduleDisplayRecord } from "@/lib/account/types"

export function CheerScheduleManager({
  schedules,
  teams,
  coaching,
  query,
  onQueryChange,
}: {
  schedules: CheerScheduleDisplayRecord[]
  teams: CheerBillingRecord[]
  coaching: ScheduleCoaching
  query: string
  onQueryChange: (query: string) => void
}) {
  return (
    <ScheduleManager
      kind="cheer"
      heading="Practice times"
      emptyMessage="No cheer schedules yet."
      rows={schedules.map((schedule) =>
        toCheerScheduleRow(schedule, coaching.coachesFor("cheer", schedule.scheduleId))
      )}
      programs={teams.map((team) => ({ value: team.teamId, label: team.teamName }))}
      canAdd={teams.length > 0}
      coaching={coaching}
      query={query}
      onQueryChange={onQueryChange}
      save={(draft, row) =>
        saveCheerSchedule({
          scheduleId: row?.scheduleId,
          teamId: draft.programId,
          dayOfWeek: draft.dayOfWeek,
          startTime: draft.startTime,
          endTime: draft.endTime,
          isActive: draft.isActive,
        })
      }
      remove={(row) => deleteCheerSchedule(row.scheduleId)}
    />
  )
}
