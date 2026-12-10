import { CalendarDays } from "lucide-react"

import { ParentCalendar } from "@/components/account/parent_calendar"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { personalCalendarDaysAhead, type CalendarSession } from "@/lib/calendar"
import type { DeadPeriodRecord } from "@/lib/account/types"

export function ParentSchedule({
  sessions,
  deadPeriods,
  todayDateKey,
  showSectionHeading = true,
  canReportAbsences = true,
  canResetFeed = true,
}: {
  sessions: CalendarSession[]
  deadPeriods: DeadPeriodRecord[]
  todayDateKey: string
  showSectionHeading?: boolean
  canReportAbsences?: boolean
  canResetFeed?: boolean
}) {
  const ScheduleHeading = showSectionHeading ? "h3" : "h2"

  return (
    <section id="schedule" className="min-w-0 scroll-mt-24 space-y-4" aria-labelledby={showSectionHeading ? "calendar-heading" : "personal-schedule-heading"}>
      {showSectionHeading ? <h2 id="calendar-heading" className="flex items-center gap-2 text-2xl font-bold">
        <CalendarDays className="size-5 shrink-0" aria-hidden="true" />
        Calendar
      </h2> : null}
      <Card className="min-w-0 rounded-lg bg-white dark:bg-black">
        <CardHeader>
          <CardTitle>
            <ScheduleHeading id="personal-schedule-heading" className="text-xl font-semibold">
              Personal schedule
            </ScheduleHeading>
          </CardTitle>
          <CardDescription>
            Class sessions and cheer practices for your athletes’ approved and active enrollments, through the next {personalCalendarDaysAhead} days.
            Select a session to report an absence, or subscribe to keep it in your own calendar app.
          </CardDescription>
        </CardHeader>
        <CardContent className="min-w-0">
          <ParentCalendar
            sessions={sessions}
            deadPeriods={deadPeriods}
            todayDateKey={todayDateKey}
            daysAhead={personalCalendarDaysAhead}
            canReportAbsences={canReportAbsences}
            canResetFeed={canResetFeed}
          />
        </CardContent>
      </Card>
    </section>
  )
}
