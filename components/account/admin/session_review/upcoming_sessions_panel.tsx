"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ClassSessionDisplayRecord } from "@/lib/account/types"
import { Ban, CalendarDays, ChevronDown } from "lucide-react"
import { formatSessionDate as formatDate, formatSessionStatus, getSessionScheduleDisplay as getScheduleDisplay, getSessionStatusVariant } from "@/lib/account/session_presentation"
import { getSessionTime, isScheduledSession, getParentEmailCount, formatWeekRange, groupSessionsByWeek } from "./helpers"

export function SessionCancelButton({
  session,
  canCancelSessions,
  isCanceling,
  onCancelSession,
  className,
  size = "sm",
}: {
  session: ClassSessionDisplayRecord
  canCancelSessions: boolean
  isCanceling: boolean
  onCancelSession: (session: ClassSessionDisplayRecord) => void
  className?: string
  size?: React.ComponentProps<typeof Button>["size"]
}) {
  if (!canCancelSessions || !isScheduledSession(session)) {
    return null
  }

  return (
    <Button
      type="button"
      size={size}
      variant="destructive"
      className={className}
      disabled={isCanceling}
      onClick={(event) => {
        event.stopPropagation()
        onCancelSession(session)
      }}
    >
      <Ban />
      {isCanceling ? "Canceling" : "Cancel"}
    </Button>
  )
}

export function UpcomingSessionsPanel({
  sessions,
  open,
  canCancelSessions,
  cancelingSessionId,
  onOpenChange,
  onCancelSession,
}: {
  sessions: ClassSessionDisplayRecord[]
  open: boolean
  canCancelSessions: boolean
  cancelingSessionId: string | null
  onOpenChange: (open: boolean) => void
  onCancelSession: (session: ClassSessionDisplayRecord) => void
}) {
  const contentId = React.useId()
  const weekGroups = React.useMemo(() => groupSessionsByWeek(sessions), [sessions])
  const [openWeekKeys, setOpenWeekKeys] = React.useState<Set<string>>(
    () =>
      new Set()
  )

  function toggleWeek(weekStartDateKey: string) {
    setOpenWeekKeys((current) => {
      const next = new Set(current)
      
      if (next.has(weekStartDateKey)) {
        next.delete(weekStartDateKey)
      } else {
        next.add(weekStartDateKey)
      }

      return next
    })
  }

  return (
    <div className="rounded-lg border bg-muted/20">
      <Button
        type="button"
        variant="outline"
        className="h-10 w-full justify-between"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => onOpenChange(!open)}
      >
        <span className="flex min-w-0 items-center gap-2">
          <CalendarDays />
          <span className="truncate">{open ? "Hide upcoming sessions" : "View upcoming sessions"}</span>
        </span>
        <span className="flex items-center gap-2">
          <Badge variant="secondary">{sessions.length}</Badge>
          <ChevronDown
            className={
              open ? "rotate-180 transition-transform" : "transition-transform"
            }
          />
        </span>
      </Button>
      {open ? (
        <div
          id={contentId}
          className="mt-3 max-h-[min(34rem,58svh)] space-y-3 overflow-y-auto overscroll-contain pr-1"
        >
          {weekGroups.length ? (
            weekGroups.map((group) => {
              const weekOpen = openWeekKeys.has(group.weekStartDateKey)

            return (
                <div
                  key={group.weekStartDateKey}
                  className="rounded-lg border bg-background"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 w-full justify-between rounded-lg px-3"
                    aria-expanded={weekOpen}
                    onClick={() => toggleWeek(group.weekStartDateKey)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <CalendarDays />
                      <span className="truncate">
                        {formatWeekRange(group.weekStartDateKey)}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge variant="outline">{group.sessions.length}</Badge>
                      <ChevronDown
                        className={
                          weekOpen
                            ? "rotate-180 transition-transform"
                            : "transition-transform"
                        }
                      />
                    </span>
                  </Button>
                  {weekOpen ? (
                    <div className="space-y-3 border-t p-3 max-h-[min(34rem,58svh)] overflow-y-auto">
                      {group.sessions.map((session) => (
                        <div
                          key={session.sessionId}
                          className="rounded-lg border bg-muted/20 p-3"
                        >
                          <div className="flex flex-row items-start justify-between">
                            <div className="flex flex-col gap-1">
                              <div className="flex flex-row gap-3 font-medium">
                                {session.className}
                                <div className="flex flex-row gap-1 items-center">
                                  <Badge
                                    className="w-fit"
                                    variant={getSessionStatusVariant(session.status)}
                                  >
                                    {formatSessionStatus(session.status)}
                                  </Badge>
                                  {session.type === "makeup" && (
                                    <Badge
                                      className="w-fit"
                                      variant="warning"
                                    >
                                      {session.type}
                                    </Badge>
                                  )}
                                </div>
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {formatDate(session.sessionDate)} -{" "}
                                {getSessionTime(session)}
                              </div>
                            </div>
                            <SessionCancelButton
                              session={session}
                              canCancelSessions={canCancelSessions}
                              isCanceling={
                              cancelingSessionId === session.sessionId
                              }
                              onCancelSession={onCancelSession}
                              className="mt-3 h-10 w-auto"
                              size="lg"
                            />
                          </div>
                          <div className="mt-3 md:mt-1 grid gap-3 text-sm sm:grid-cols-3">
                            <div>
                              <div className="text-xs font-medium text-muted-foreground">
                                Schedule
                              </div>
                              <div>{getScheduleDisplay(session)}</div>
                            </div>
                            <div>
                              <div className="text-xs font-medium text-muted-foreground">
                                Expected
                              </div>
                              <div>{session.expectedAthletes.length}</div>
                            </div>
                            <div>
                              <div className="text-xs font-medium text-muted-foreground">
                                Parent emails
                              </div>
                              <div>{getParentEmailCount(session)}</div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
                )
            })
          ) : (
            <div className="rounded-lg border border-dashed bg-background p-5 text-center text-sm text-muted-foreground">
              No upcoming scheduled sessions match the current filters.
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
