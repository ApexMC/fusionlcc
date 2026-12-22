import Link from "next/link"
import { CalendarX2, Clock, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { AdminHomeData } from "@/lib/account/data/admin-home"
import { getDateTimeInTimeZone, organizationTimeZone, parseDateKeyParts } from "@/lib/date_keys"
import { formatLocalTime } from "@/lib/local_time"
import { cn } from "@/lib/utils"

function formatDateKeyLabel(dateKey: string) {
  const parts = parseDateKeyParts(dateKey)
  if (!parts) return dateKey
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)))
}

function formatClockTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(date)
}

function attendanceBadge(session: AdminHomeData["today"]["sessions"][number], hasStarted: boolean) {
  if (session.canceled) return <Badge variant="outline">Canceled</Badge>
  if (!session.expected) return <Badge variant="outline">No roster</Badge>
  if (session.recorded >= session.expected) return <Badge variant="success">Attendance done</Badge>
  if (session.recorded > 0) return <Badge variant="warning">{session.recorded}/{session.expected} marked</Badge>
  return hasStarted
    ? <Badge variant="warning">Attendance needed</Badge>
    : <Badge variant="outline">{session.expected} expected</Badge>
}

/** Today's sessions, who's on the clock, and upcoming cancellations. */
export function TodayPanel({
  today,
  todayDateKey,
  now,
}: {
  today: AdminHomeData["today"]
  todayDateKey: string
  /** Request time in ms, passed in so rendering stays pure. */
  now: number
}) {
  return (
    <section aria-labelledby="today-heading" className="grid w-full gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card className="bg-white dark:bg-black">
        <CardHeader>
          <CardTitle id="today-heading" className="flex items-center gap-2 text-lg">
            <Users className="size-5" aria-hidden="true" />
            Today · {formatDateKeyLabel(todayDateKey)}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {today.sessions.length ? (
            <ul className="divide-y rounded-lg border">
              {today.sessions.map((session) => {
                const startsAt = session.startsAt
                  ? getDateTimeInTimeZone(todayDateKey, session.startsAt, organizationTimeZone)
                  : null
                const hasStarted = Boolean(startsAt && startsAt.getTime() <= now)
                return (
                  <li key={session.key} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <Link
                        href={`/account/admin/sessions?kind=${session.program}&session=${encodeURIComponent(session.sessionId)}`}
                        className={cn(
                          "inline-flex items-center font-medium pointer-coarse:min-h-11",
                          session.canceled ? "text-muted-foreground line-through" : "hover:underline"
                        )}
                      >
                        {session.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {formatLocalTime(session.startsAt)}–{formatLocalTime(session.endsAt)}
                        {" · "}
                        {session.coachNames.length ? session.coachNames.join(", ") : "No coach assigned"}
                      </div>
                    </div>
                    {attendanceBadge(session, hasStarted)}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No class or cheer sessions are scheduled today.</p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4">
        <Card className="bg-white dark:bg-black">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Clock className="size-5" aria-hidden="true" />
              Clocked in
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {!today.timeClockAvailable ? (
              <p className="text-muted-foreground">The time clock is not set up.</p>
            ) : today.clockedIn.length ? (
              <ul className="space-y-1">
                {today.clockedIn.map((entry) => (
                  <li key={entry.entryId} className="flex justify-between gap-2">
                    <span>{entry.coachName}</span>
                    <span className="text-muted-foreground">since {formatClockTime(entry.clockInAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">Nobody is clocked in.</p>
            )}
          </CardContent>
        </Card>
        <Card className="bg-white dark:bg-black">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <CalendarX2 className="size-5" aria-hidden="true" />
              Cancellations this week
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {today.cancellations.length ? (
              <ul className="space-y-1">
                {today.cancellations.slice(0, 8).map((item) => (
                  <li key={item.key} className="flex justify-between gap-2">
                    <span>{item.name}</span>
                    <span className="text-muted-foreground">
                      {item.date === todayDateKey ? "Today" : formatDateKeyLabel(item.date)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">No canceled sessions in the next 7 days.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
