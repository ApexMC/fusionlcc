"use client"

import Link from "next/link"
import { ChevronDown, UserPlus } from "lucide-react"

import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

import type { ScheduleCoach, ScheduleRow } from "./schedule_rows"

/** A schedule's coaches, and the list to add or remove them from. */
export function ScheduleCoachPicker({
  row,
  coaches,
  limitsCoaches,
  onOpenChange,
  onChange,
}: {
  row: ScheduleRow
  /** Coaches who can be assigned. */
  coaches: ScheduleCoach[]
  /** Whether assignments already decide what each coach sees. */
  limitsCoaches: boolean
  onOpenChange: (open: boolean) => void
  onChange: (coachUserId: string, assigned: boolean) => void
}) {
  const assignedIds = new Set(row.coaches.map((coach) => coach.userId))
  // Archived coaches can be taken off a schedule, but not added to one.
  const choices = [...coaches, ...row.coaches.filter((coach) => coach.archived)]

  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        {row.coaches.length ? (
          <Button
            type="button"
            variant="ghost"
            className="-mx-2 h-auto min-h-8 max-w-full shrink justify-start px-2 py-1 text-left font-normal whitespace-normal"
          >
            <span className="sr-only">Change coaches for {row.programName}, {row.scheduleLabel}: </span>
            <span className="min-w-0">{row.coaches.map((coach) => coach.name).join(", ")}</span>
            <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </Button>
        ) : (
          <Button type="button" variant="outline" size="sm">
            <UserPlus />
            Assign coach
            <span className="sr-only"> to {row.programName}, {row.scheduleLabel}</span>
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={`Coaches for ${row.programName}, ${row.scheduleLabel}`}
        className="flex max-h-(--radix-popover-content-available-height) w-64 flex-col gap-2 p-3"
      >
        <div>
          <div className="text-sm font-medium">Coaches</div>
          <div className="text-xs text-muted-foreground">
            {row.programName} · {row.scheduleLabel}
          </div>
        </div>
        {choices.length ? (
          <ul className="-mx-1.5 max-h-64 min-h-0 overflow-y-auto overscroll-contain">
            {choices.map((coach) => (
              <li key={coach.userId}>
                <label className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-accent pointer-coarse:min-h-11">
                  <input
                    type="checkbox"
                    checked={assignedIds.has(coach.userId)}
                    onChange={(event) => onChange(coach.userId, event.target.checked)}
                    className="size-4 shrink-0"
                  />
                  <span className="min-w-0 break-words">{coach.name}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            There are no coach accounts yet. Add one on the{" "}
            <Link href={adminDashboardRoutes.staff.href} className="underline underline-offset-4">
              Staff page
            </Link>
            .
          </p>
        )}
        {!limitsCoaches && choices.length ? (
          <p className="border-t pt-2 text-xs text-muted-foreground">
            Every coach sees every session now. After the first assignment, coaches see only their
            own schedules.
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
