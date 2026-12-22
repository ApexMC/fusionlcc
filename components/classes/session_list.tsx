import { CalendarOff } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { CalendarSession, ScheduleEntry } from "@/lib/calendar"
import { cn } from "@/lib/utils"

function formatDay(dateKey: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(`${dateKey}T00:00:00Z`))
}

function DateBlock({ dateKey, today }: { dateKey: string; today: boolean }) {
  return (
    <div
      className={cn(
        "flex w-14 shrink-0 flex-col items-center rounded-lg border py-1.5 leading-tight",
        today ? "border-purple-600 bg-purple-600 text-white" : "bg-background"
      )}
    >
      <span className="text-xs font-medium">{today ? "Today" : formatDay(dateKey, { weekday: "short" })}</span>
      <span className="text-lg font-bold tabular-nums">{formatDay(dateKey, { day: "numeric" })}</span>
      <span className="text-xs">{formatDay(dateKey, { month: "short" })}</span>
    </div>
  )
}

function SessionRow({
  session,
  todayDateKey,
  onSelect,
}: {
  session: CalendarSession
  todayDateKey: string
  onSelect?: (session: CalendarSession) => void
}) {
  const canceled = ["canceled", "cancelled"].includes(session.status.trim().toLowerCase())
  const makeup = session.type?.toLowerCase() === "makeup"
  const absent = session.athletes?.filter((athlete) => athlete.absence).map((athlete) => athlete.athleteName) ?? []
  const content = (
    <>
      <DateBlock dateKey={session.sessionDate} today={session.sessionDate === todayDateKey} />
      <span className="min-w-0 flex-1">
        <span className={cn("block font-medium text-foreground", canceled && "line-through")}>{session.className}</span>
        <span className="block text-sm text-muted-foreground">{session.timeLabel}</span>
        {session.athleteNames?.length ? (
          <span className="block text-sm text-muted-foreground">{session.athleteNames.join(", ")}</span>
        ) : null}
        {canceled || makeup || absent.length ? (
          <span className="mt-1 flex flex-wrap gap-1.5">
            {canceled ? <Badge variant="destructive">Canceled</Badge> : null}
            {makeup ? <Badge variant="secondary">Makeup</Badge> : null}
            {absent.length ? <Badge variant="warning">Absence reported</Badge> : null}
          </span>
        ) : null}
      </span>
    </>
  )
  const className = "flex w-full items-center gap-3 rounded-lg border bg-background p-3 text-left"

  return onSelect ? (
    <button
      type="button"
      className={cn(className, "outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring")}
      onClick={() => onSelect(session)}
    >
      {content}
      <span className="sr-only">Open session details</span>
    </button>
  ) : (
    <div className={className}>{content}</div>
  )
}

/** Upcoming sessions and breaks as a list, which reads better than a month grid on phones. */
export function SessionList({
  entries,
  todayDateKey,
  breakLabel = "No programs",
  onSelect,
}: {
  entries: ScheduleEntry[]
  todayDateKey: string
  breakLabel?: string
  onSelect?: (session: CalendarSession) => void
}) {
  return (
    <ol className="space-y-2">
      {entries.map((entry) => (
        <li key={entry.key}>
          {entry.kind === "session" ? (
            <SessionRow session={entry.session} todayDateKey={todayDateKey} onSelect={onSelect} />
          ) : (
            <p className="flex items-center gap-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
              <CalendarOff className="size-4 shrink-0" aria-hidden="true" />
              <span>
                <span className="font-medium">{breakLabel}</span>{" "}
                {entry.startsAt === entry.endsAt
                  ? formatDay(entry.startsAt, { month: "short", day: "numeric" })
                  : `${formatDay(entry.startsAt, { month: "short", day: "numeric" })} – ${formatDay(entry.endsAt, { month: "short", day: "numeric" })}`}
              </span>
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}
