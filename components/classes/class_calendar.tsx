"use client"

import * as React from "react"

import MonthlyCalendar from "@/components/classes/monthly_calendar"
import { SessionList } from "@/components/classes/session_list"
import { Button } from "@/components/ui/button"
import { SmartSelect } from "@/components/ui/smart-select"
import {
  getUpcomingSchedule,
  publicCalendarDaysAhead,
  type CalendarSession,
} from "@/lib/calendar"
import type { PublicDeadPeriod } from "@/lib/classes/data"

const allClasses = "all"
const listPageSize = 15

/** The public class calendar: a month grid, or a list on smaller screens. */
export function ClassCalendar({
  sessions,
  deadPeriods,
  todayDateKey,
}: {
  sessions: CalendarSession[]
  deadPeriods: PublicDeadPeriod[]
  todayDateKey: string
}) {
  const [classId, setClassId] = React.useState(allClasses)
  const [listLength, setListLength] = React.useState(listPageSize)

  const classOptions = React.useMemo(() => {
    const byId = new Map(sessions.map((session) => [session.classId, session.className]))

    return Array.from(byId, ([value, label]) => ({ value, label })).sort((first, second) =>
      first.label.localeCompare(second.label, undefined, { numeric: true })
    )
  }, [sessions])

  const upcoming = React.useMemo(
    () =>
      getUpcomingSchedule(
        sessions.filter((session) => classId === allClasses || session.classId === classId),
        deadPeriods,
        todayDateKey,
        publicCalendarDaysAhead
      ),
    [sessions, classId, deadPeriods, todayDateKey]
  )

  return (
    <>
      {/* The month grid needs about 840px, so smaller screens get a list. */}
      <div className="space-y-4 lg:hidden">
        {classOptions.length > 1 ? (
          <div>
            <label
              htmlFor="class-calendar-filter"
              className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
            >
              Show class
            </label>
            <SmartSelect
              id="class-calendar-filter"
              value={classId}
              onValueChange={(nextClassId) => {
                setClassId(nextClassId)
                setListLength(listPageSize)
              }}
              options={[{ value: allClasses, label: "All classes" }, ...classOptions]}
              searchPlaceholder="Search classes..."
              className="mt-2 min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
            />
          </div>
        ) : null}
        {upcoming.length ? (
          <SessionList
            entries={upcoming.slice(0, listLength)}
            todayDateKey={todayDateKey}
            breakLabel="No classes"
          />
        ) : (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No class sessions are scheduled in the next {publicCalendarDaysAhead} days.
          </p>
        )}
        {upcoming.length > listLength ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={() => setListLength((length) => length + listPageSize)}
          >
            Show more
          </Button>
        ) : null}
      </div>
      <div className="hidden lg:block">
        <MonthlyCalendar
          sessions={sessions}
          deadPeriods={deadPeriods}
          todayDateKey={todayDateKey}
        />
      </div>
    </>
  )
}
