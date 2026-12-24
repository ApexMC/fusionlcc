"use client"

import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { formatLocalTime } from "@/lib/local_time"
import { formatDay } from "@/lib/scheduling"

import { isFull, type ScheduleRow } from "./schedule_rows"

export function RowStatusBadge({ row }: { row: ScheduleRow }) {
  return (
    <Badge variant={row.isActive ? "success" : "outline"}>
      {row.isActive ? "active" : "inactive"}
    </Badge>
  )
}

/** Whether new requests for this time will have to wait. */
export function RowFlags({ row }: { row: ScheduleRow }) {
  return (
    <>
      {isFull(row) ? (
        <Badge variant="warning" title="New requests go on the waitlist">
          full
        </Badge>
      ) : null}
      {row.roster?.waitlisted ? (
        <Badge variant="warning">{row.roster.waitlisted} waitlisted</Badge>
      ) : null}
    </>
  )
}

export function RowTime({ row }: { row: ScheduleRow }) {
  return (
    <>
      <div>{formatDay(row.dayOfWeek)}</div>
      <div className="text-xs text-muted-foreground">
        {formatLocalTime(row.startTime)} - {formatLocalTime(row.endTime)}
      </div>
    </>
  )
}

/** How many athletes are enrolled, which opens their names. */
export function RowRoster({ row }: { row: ScheduleRow }) {
  if (!row.roster) return null

  const { athleteNames, enrolled, capacity } = row.roster

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          aria-label={`${enrolled}${capacity ? ` of ${capacity}` : ""} athletes enrolled in ${row.programName}, ${row.scheduleLabel}. View roster.`}
        >
          <Badge variant="outline">{capacity ? `${enrolled} / ${capacity}` : enrolled}</Badge>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-(--radix-popover-content-available-height) w-64 overflow-y-auto"
      >
        <div className="text-sm font-medium">Enrolled athletes</div>
        {athleteNames.length ? (
          <ul className="mt-2 grid gap-1 text-sm">
            {athleteNames.map((athleteName, index) => (
              <li key={`${athleteName}-${index}`}>{athleteName}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No athletes enrolled.</p>
        )}
      </PopoverContent>
    </Popover>
  )
}
