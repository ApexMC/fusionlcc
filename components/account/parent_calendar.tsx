"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { CalendarPlus, Copy, Loader2, RefreshCw, UserRoundX, Users } from "lucide-react"

import { reportAbsence, withdrawAbsence } from "@/app/actions/absences"
import { getCalendarFeedLink, resetCalendarFeedLink } from "@/app/actions/calendar-feed"
import { SessionList } from "@/components/classes/session_list"
import MonthlyCalendar from "@/components/classes/monthly_calendar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/toast"
import { getUpcomingSchedule, type CalendarSession, type CalendarSessionAthlete } from "@/lib/calendar"
import type { PublicDeadPeriod } from "@/lib/classes/data"
import { cn } from "@/lib/utils"

const allAthletes = "all"
const listPageSize = 10

function isCanceled(session: CalendarSession) {
  return ["canceled", "cancelled"].includes(session.status.trim().toLowerCase())
}

function formatSessionDate(dateKey: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${dateKey}T00:00:00Z`))
}

function sessionAthletes(session: CalendarSession): CalendarSessionAthlete[] {
  if (session.athletes?.length) return session.athletes
  return (session.athleteNames ?? []).map((athleteName) => ({
    athleteId: athleteName,
    athleteName,
    enrollmentId: null,
    absence: null,
  }))
}

function filterSession(session: CalendarSession, athleteId: string): CalendarSession | null {
  if (athleteId === allAthletes) return session
  const athletes = sessionAthletes(session).filter((athlete) => athlete.athleteId === athleteId)
  if (!athletes.length) return null
  return {
    ...session,
    athletes,
    athleteNames: athletes.map((athlete) => athlete.athleteName),
  }
}

function SubscribeDialog({
  open,
  onOpenChange,
  canReset,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  canReset: boolean
}) {
  const [url, setUrl] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()
  const { toast } = useToast()

  React.useEffect(() => {
    if (!open || url) return
    startTransition(async () => {
      const result = await getCalendarFeedLink()
      if (result.ok) setUrl(result.url)
      else setError(result.message)
    })
  }, [open, url])

  function copy() {
    if (!url) return
    navigator.clipboard.writeText(url).then(
      () => toast({ title: "Link copied", description: "Paste it into your calendar app's subscribe option.", variant: "success" }),
      () => toast({ title: "Copy failed", description: "Select the link and copy it manually.", variant: "error" })
    )
  }

  function reset() {
    setError(null)
    startTransition(async () => {
      const result = await resetCalendarFeedLink()
      if (result.ok) {
        setUrl(result.url)
        toast({ title: "Calendar link reset", description: result.message, variant: "success" })
      } else {
        setError(result.message)
      }
    })
  }

  const webcalUrl = url?.replace(/^https?:/, "webcal:")

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Subscribe to your family calendar</DialogTitle>
          <DialogDescription>
            Add this private link to Google Calendar, Apple Calendar, or Outlook. Sessions,
            cancellations, and makeups update automatically for the next six months.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="calendar-feed-url">Private calendar link</Label>
          <div className="flex gap-2">
            <Input
              id="calendar-feed-url"
              readOnly
              value={url ?? (pending ? "Loading…" : "")}
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button type="button" variant="outline" size="icon" onClick={copy} disabled={!url} aria-label="Copy calendar link">
              <Copy />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Anyone with this link can see your athletes&apos; schedule. Reset it if it was shared by mistake.
          </p>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {canReset ? (
            <Button type="button" variant="ghost" onClick={reset} disabled={pending || !url}>
              <RefreshCw />
              Reset link
            </Button>
          ) : <span />}
          <Button asChild disabled={!webcalUrl}>
            <a href={webcalUrl ?? "#"} aria-disabled={!webcalUrl}>
              <CalendarPlus />
              Open in calendar app
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SessionDialog({
  session,
  todayDateKey,
  canReportAbsences,
  onClose,
}: {
  session: CalendarSession | null
  todayDateKey: string
  canReportAbsences: boolean
  onClose: () => void
}) {
  const router = useRouter()
  const { toast } = useToast()
  const [reportingAthleteId, setReportingAthleteId] = React.useState<string | null>(null)
  const [reason, setReason] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  if (!session) return null

  const athletes = sessionAthletes(session)
  const canceled = isCanceled(session)
  const upcoming = session.sessionDate >= todayDateKey
  const reportable = canReportAbsences && upcoming && !canceled && Boolean(session.athletes?.length)

  function submit(athlete: CalendarSessionAthlete) {
    if (!session) return
    setError(null)
    startTransition(async () => {
      const result = await reportAbsence({
        sessionKey: session.sessionId,
        athleteId: athlete.athleteId,
        reason,
      })
      if (!result.ok) {
        setError(result.message)
        return
      }
      toast({ title: "Absence reported", description: result.message, variant: "success" })
      onClose()
      router.refresh()
    })
  }

  function withdraw(athlete: CalendarSessionAthlete) {
    if (!session) return
    setError(null)
    startTransition(async () => {
      const result = await withdrawAbsence({ sessionKey: session.sessionId, athleteId: athlete.athleteId })
      if (!result.ok) {
        setError(result.message)
        return
      }
      toast({ title: "Absence withdrawn", description: result.message, variant: "success" })
      onClose()
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{session.className}</DialogTitle>
          <DialogDescription>
            {formatSessionDate(session.sessionDate)} · {session.timeLabel}
            {session.type?.toLowerCase() === "makeup" ? " · Makeup session" : ""}
          </DialogDescription>
        </DialogHeader>
        {canceled ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            This session is canceled.
          </p>
        ) : null}
        <ul className="space-y-3" aria-label="Athletes in this session">
          {athletes.map((athlete) => {
            const isReporting = reportingAthleteId === athlete.athleteId
            return (
              <li key={athlete.athleteId} className="rounded-lg border bg-background p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{athlete.athleteName}</span>
                  {athlete.absence ? (
                    <Badge variant={athlete.absence.status === "confirmed" ? "secondary" : "warning"}>
                      {athlete.absence.status === "confirmed" ? "Absence confirmed" : "Absence reported"}
                    </Badge>
                  ) : null}
                </div>
                {athlete.absence?.reason ? (
                  <p className="mt-1 text-sm text-muted-foreground">{athlete.absence.reason}</p>
                ) : null}
                {reportable && athlete.absence?.status === "pending" ? (
                  <Button type="button" variant="ghost" size="sm" className="mt-2" disabled={pending} onClick={() => withdraw(athlete)}>
                    Withdraw report
                  </Button>
                ) : null}
                {reportable && !athlete.absence && !isReporting ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    disabled={pending}
                    onClick={() => {
                      setReportingAthleteId(athlete.athleteId)
                      setReason("")
                    }}
                  >
                    <UserRoundX />
                    Report absence
                  </Button>
                ) : null}
                {isReporting ? (
                  <form
                    className="mt-3 space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault()
                      submit(athlete)
                    }}
                  >
                    <Label htmlFor={`absence-reason-${athlete.athleteId}`}>Reason (optional)</Label>
                    <Textarea
                      id={`absence-reason-${athlete.athleteId}`}
                      value={reason}
                      maxLength={300}
                      placeholder="For example: sick, family trip"
                      onChange={(event) => setReason(event.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Coaches see this on the roster as an excused absence to confirm.
                    </p>
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" disabled={pending}>
                        {pending ? <Loader2 className="animate-spin" /> : null}
                        Report absence
                      </Button>
                      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setReportingAthleteId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : null}
              </li>
            )
          })}
        </ul>
        {!reportable && canReportAbsences && !upcoming ? (
          <p className="text-xs text-muted-foreground">Absences can be reported for today and upcoming sessions.</p>
        ) : null}
        {!canReportAbsences ? (
          <p className="text-xs text-muted-foreground">Your family access does not allow reporting absences.</p>
        ) : null}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      </DialogContent>
    </Dialog>
  )
}

export function ParentCalendar({
  sessions,
  deadPeriods,
  todayDateKey,
  daysAhead,
  canReportAbsences,
  canResetFeed,
}: {
  sessions: CalendarSession[]
  deadPeriods: PublicDeadPeriod[]
  todayDateKey: string
  daysAhead: number
  canReportAbsences: boolean
  canResetFeed: boolean
}) {
  const [athleteId, setAthleteId] = React.useState(allAthletes)
  const [selectedSessionId, setSelectedSessionId] = React.useState<string | null>(null)
  const [subscribeOpen, setSubscribeOpen] = React.useState(false)
  const [listLength, setListLength] = React.useState(listPageSize)

  const athletes = React.useMemo(() => {
    const byId = new Map<string, string>()
    sessions.forEach((session) =>
      sessionAthletes(session).forEach((athlete) => byId.set(athlete.athleteId, athlete.athleteName))
    )
    return Array.from(byId, ([id, name]) => ({ id, name })).sort((first, second) =>
      first.name.localeCompare(second.name)
    )
  }, [sessions])

  const visibleSessions = React.useMemo(
    () => sessions.flatMap((session) => {
      const filtered = filterSession(session, athleteId)
      return filtered ? [filtered] : []
    }),
    [sessions, athleteId]
  )

  const upcoming = React.useMemo(
    () => getUpcomingSchedule(visibleSessions, deadPeriods, todayDateKey, daysAhead),
    [visibleSessions, deadPeriods, todayDateKey, daysAhead]
  )

  const selectedSession = selectedSessionId
    ? sessions.find((session) => session.sessionId === selectedSessionId) ?? null
    : null

  const toolbar = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {athletes.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Show athlete">
          <Users className="size-4 text-muted-foreground" aria-hidden="true" />
          {[{ id: allAthletes, name: "All athletes" }, ...athletes].map((athlete) => (
            <Button
              key={athlete.id}
              type="button"
              size="sm"
              variant={athleteId === athlete.id ? "secondary" : "ghost"}
              aria-pressed={athleteId === athlete.id}
              className={cn("h-7 px-2.5 text-xs", athleteId === athlete.id && "font-semibold")}
              onClick={() => setAthleteId(athlete.id)}
            >
              {athlete.name}
            </Button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Select a session to see details or report an absence.</p>
      )}
      <Button type="button" variant="outline" size="sm" onClick={() => setSubscribeOpen(true)}>
        <CalendarPlus />
        Subscribe
      </Button>
    </div>
  )

  return (
    <>
      {/* The month grid needs about 840px, so smaller screens get a list. */}
      <div className="space-y-4 lg:hidden">
        {toolbar}
        {upcoming.length ? (
          <SessionList
            entries={upcoming.slice(0, listLength)}
            todayDateKey={todayDateKey}
            onSelect={(session) => setSelectedSessionId(session.sessionId)}
          />
        ) : (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No sessions are scheduled for your athletes in this window.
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
          sessions={visibleSessions}
          deadPeriods={deadPeriods}
          todayDateKey={todayDateKey}
          daysAhead={daysAhead}
          personal
          toolbar={toolbar}
          onSessionSelect={(session) => setSelectedSessionId(session.sessionId)}
        />
      </div>
      <SessionDialog
        key={selectedSessionId ?? "none"}
        session={selectedSession}
        todayDateKey={todayDateKey}
        canReportAbsences={canReportAbsences}
        onClose={() => setSelectedSessionId(null)}
      />
      <SubscribeDialog open={subscribeOpen} onOpenChange={setSubscribeOpen} canReset={canResetFeed} />
    </>
  )
}
