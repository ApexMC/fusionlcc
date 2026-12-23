"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { SmartSelect } from "@/components/ui/smart-select"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/toast"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { updateClassSessionAttendanceBatch } from "@/app/actions/class-attendance"
import { cancelClassSession, createMakeupClassSession, sendClassSessionCancellationNotice } from "@/app/actions/class-sessions"
import type { ClassSessionDisplayRecord } from "@/lib/account/types"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ArrowUpDown, Ban, CalendarDays, ChevronDown, ClipboardCheck, Search, X } from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getDateKey, getDateKeyInTimeZone as getLocalDateKey } from "@/lib/date_keys"
import { isCanceledSession } from "@/lib/account/attendance"
import { formatSessionDate as formatDate, formatSessionStatus, getSessionScheduleDisplay as getScheduleDisplay, getSessionStatusVariant } from "@/lib/account/session_presentation"
import { AttendanceReviewTable } from "@/components/account/admin/session_review/attendance_review_table"
import { SortHeaderButton } from "@/components/account/admin/session_review/sort_header_button"
import { UpcomingSessionsPanel } from "@/components/account/admin/session_review/upcoming_sessions_panel"
import { useAttendanceWork } from "@/components/account/admin/session_review/attendance_work"
import { attendanceFilterOptions, sortOptions, selectControlClassName, type AttendanceFilter, type SortKey, type SortDirection, type FilterOption, getDefaultDateRange, getSessionTime, getTimeInputValue, getSessionDurationMinutes, getAttendanceSummary, matchesAttendanceFilter, getScheduleFilterValue, isFutureScheduledSession, getParentEmailCount, matchesSearch, isInDateRange, compareText, compareSessions, getDefaultSortDirection, shouldIgnoreRowClick } from "@/components/account/admin/session_review/helpers"

// Clears the menus that stay at the top of the page.
const sessionScrollMargin = "scroll-mt-[calc(var(--account-sticky-top,5rem)+0.75rem)]"

export function SessionReview({
  sessions,
  canCancelSessions = false,
  initialSessionId,
  program = "class",
  saveAttendance = updateClassSessionAttendanceBatch,
  attendanceUnavailableReason,
}: {
  sessions: ClassSessionDisplayRecord[]
  canCancelSessions?: boolean
  initialSessionId?: string
  program?: "class" | "cheer"
  saveAttendance?: typeof updateClassSessionAttendanceBatch
  attendanceUnavailableReason?: string
}) {
  const programLabel = program === "cheer" ? "Team" : "Class"
  const programPlural = program === "cheer" ? "teams" : "classes"
  const defaultDateRange = React.useMemo(() => getDefaultDateRange(), [])
  const initialSession = sessions.find((session) => session.sessionId === initialSessionId)
  const [query, setQuery] = React.useState("")
  const [dateFrom, setDateFrom] = React.useState(initialSession?.sessionDate ? getDateKey(initialSession.sessionDate) : defaultDateRange.dateFrom)
  const [dateTo, setDateTo] = React.useState(initialSession?.sessionDate ? getDateKey(initialSession.sessionDate) : defaultDateRange.dateTo)
  const [classFilter, setClassFilter] = React.useState("all")
  const [scheduleFilter, setScheduleFilter] = React.useState("all")
  const [statusFilter, setStatusFilter] = React.useState("all")
  const [attendanceFilter, setAttendanceFilter] =
    React.useState<AttendanceFilter>("all")
  const [sortKey, setSortKey] = React.useState<SortKey>("date")
  const [sortDirection, setSortDirection] =
    React.useState<SortDirection>("desc")
  const [expandedSessionId, setExpandedSessionId] = React.useState<
    string | null
  >(initialSessionId ?? null)
  const [upcomingSessionsOpen, setUpcomingSessionsOpen] =
    React.useState(false)
  const [cancelSessionTarget, setCancelSessionTarget] =
    React.useState<ClassSessionDisplayRecord | null>(null)
  const [makeupSessionTarget, setMakeupSessionTarget] =
    React.useState<ClassSessionDisplayRecord | null>(null)
  const [makeupDate, setMakeupDate] = React.useState("")
  const [makeupStartTime, setMakeupStartTime] = React.useState("")
  const [makeupDurationMinutes, setMakeupDurationMinutes] =
    React.useState("60")
  const [cancelingSessionId, setCancelingSessionId] = React.useState<
    string | null
  >(null)
  const [creatingMakeupSession, setCreatingMakeupSession] =
    React.useState(false)
  const [sendingCancellationNotice, setSendingCancellationNotice] =
    React.useState(false)
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false)
  const todayDateKey = React.useMemo(() => getLocalDateKey(), [])
  const filterPanelId = React.useId()
  const router = useRouter()
  const { toast } = useToast()
  const attendanceWork = useAttendanceWork()
  const cardRef = React.useRef<HTMLDivElement>(null)
  // Set when a session opens, so the page scrolls to it once it is on screen.
  const scrollToSessionRef = React.useRef(initialSessionId ?? null)
  const unsavedSessions = sessions.filter((session) =>
    attendanceWork.unsavedSessionIds.includes(session.sessionId)
  )
  function attendanceDisabledReason(session: ClassSessionDisplayRecord) {
    if (attendanceUnavailableReason) return attendanceUnavailableReason
    if (program !== "cheer") return undefined
    const date = getDateKey(session.sessionDate)
    return !date || date > todayDateKey || isCanceledSession(session.status)
      ? "Attendance is available for dated sessions today or earlier that have not been canceled."
      : undefined
  }
  const classOptions = React.useMemo(
    () =>
      Array.from(new Set(sessions.map((session) => session.className)))
        .filter(Boolean)
        .sort(compareText),
    [sessions]
  )
  const scheduleOptions = React.useMemo<FilterOption[]>(() => {
    const schedulesByValue = new Map<string, string>()

    sessions.forEach((session) => {
      schedulesByValue.set(
        getScheduleFilterValue(session),
        getScheduleDisplay(session)
      )
    })

    return Array.from(schedulesByValue.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((first, second) => compareText(first.label, second.label))
  }, [sessions])
  const statusOptions = React.useMemo(
    () =>
      Array.from(new Set(sessions.map((session) => session.status)))
        .filter(Boolean)
        .sort(compareText),
    [sessions]
  )
  const filteredSessions = React.useMemo(
    () =>
      sessions
        .filter((session) => {
          if (isFutureScheduledSession(session, todayDateKey)) {
            return false
          }

          if (!matchesSearch(session, query)) {
            return false
          }

          if (!isInDateRange(session, dateFrom, dateTo)) {
            return false
          }

          if (classFilter !== "all" && session.className !== classFilter) {
            return false
          }

          if (
            scheduleFilter !== "all" &&
            getScheduleFilterValue(session) !== scheduleFilter
          ) {
            return false
          }

          if (statusFilter !== "all" && session.status !== statusFilter) {
            return false
          }

          return matchesAttendanceFilter(session, attendanceFilter)
        })
        .sort((first, second) =>
          compareSessions(first, second, sortKey, sortDirection)
        ),
    [
      attendanceFilter,
      classFilter,
      dateFrom,
      dateTo,
      query,
      scheduleFilter,
      sessions,
      sortDirection,
      sortKey,
      statusFilter,
      todayDateKey,
    ]
  )
  const upcomingSessions = React.useMemo(
    () =>
      sessions
        .filter((session) => {
          if (!isFutureScheduledSession(session, todayDateKey)) {
            return false
          }

          if (!matchesSearch(session, query)) {
            return false
          }

          if (classFilter !== "all" && session.className !== classFilter) {
            return false
          }

          if (
            scheduleFilter !== "all" &&
            getScheduleFilterValue(session) !== scheduleFilter
          ) {
            return false
          }

          if (statusFilter !== "all" && session.status !== statusFilter) {
            return false
          }

          return matchesAttendanceFilter(session, attendanceFilter)
        })
        .sort((first, second) =>
          compareSessions(first, second, "date", "asc")
        ),
    [
      attendanceFilter,
      classFilter,
      query,
      scheduleFilter,
      sessions,
      statusFilter,
      todayDateKey,
    ]
  )
  const visibleExpandedSessionId = filteredSessions.some(
    (session) => session.sessionId === expandedSessionId
  )
    ? expandedSessionId
    : null

  // Opening a session closes the one before it, which can move the new one off
  // screen. A link to a session would otherwise stop at the filters above it.
  React.useEffect(() => {
    const sessionId = scrollToSessionRef.current
    scrollToSessionRef.current = null
    if (!sessionId || sessionId !== visibleExpandedSessionId) return

    // The phone and wide layouts are both in the page; only one is displayed.
    const rows = cardRef.current?.querySelectorAll<HTMLElement>("[data-session-row]") ?? []
    Array.from(rows)
      .find((row) => row.dataset.sessionRow === sessionId && row.getClientRects().length)
      ?.scrollIntoView({ block: "start" })
  }, [visibleExpandedSessionId])

  // The open session shows this in its own bar. Repeating it above the athletes
  // would push them down at the first mark, under the next tap.
  const unsavedElsewhere = unsavedSessions.filter(
    (session) => session.sessionId !== visibleExpandedSessionId
  )
  const hasCustomDateRange =
    dateFrom !== defaultDateRange.dateFrom || dateTo !== defaultDateRange.dateTo
  const hasActiveFilters = Boolean(
    query.trim() ||
      hasCustomDateRange ||
      classFilter !== "all" ||
      scheduleFilter !== "all" ||
      statusFilter !== "all" ||
      attendanceFilter !== "all"
  )
  const hasCustomSort = sortKey !== "date" || sortDirection !== "desc"

  function toggleSession(sessionId: string) {
    const opening = expandedSessionId !== sessionId
    attendanceWork.forgetSaved(sessionId)
    scrollToSessionRef.current = opening ? sessionId : null
    setExpandedSessionId(opening ? sessionId : null)
  }

  function updateSort(nextSortKey: SortKey) {
    if (sortKey === nextSortKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"))
      return
    }

    setSortKey(nextSortKey)
    setSortDirection(getDefaultSortDirection(nextSortKey))
  }

  function resetFilters() {
    setQuery("")
    setDateFrom(defaultDateRange.dateFrom)
    setDateTo(defaultDateRange.dateTo)
    setClassFilter("all")
    setScheduleFilter("all")
    setStatusFilter("all")
    setAttendanceFilter("all")
    setSortKey("date")
    setSortDirection("desc")
  }

  function requestCancelSession(session: ClassSessionDisplayRecord) {
    setCancelSessionTarget(session)
  }

  async function confirmCancelSession() {
    if (!cancelSessionTarget) {
      return
    }

    const canceledSession = cancelSessionTarget

    setCancelingSessionId(cancelSessionTarget.sessionId)

    try {
      const result = await cancelClassSession(canceledSession.sessionId)

      if (!result.ok) {
        toast({
          title: "Session not canceled",
          description: result.message,
          variant: "error",
        })
        return
      }

      toast({
        title: "Session canceled",
        description: result.message,
        variant: result.warning ? "error" : "success",
      })
      setCancelSessionTarget(null)
      setMakeupDate("")
      setMakeupStartTime(getTimeInputValue(canceledSession.startsAt))
      setMakeupDurationMinutes(String(getSessionDurationMinutes(canceledSession)))
      setMakeupSessionTarget(canceledSession)
      router.refresh()
    } catch (error) {
      toast({
        title: "Session not canceled",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setCancelingSessionId(null)
    }
  }

  function resetMakeupSessionDecision() {
    setMakeupSessionTarget(null)
    setMakeupDate("")
    setMakeupStartTime("")
    setMakeupDurationMinutes("60")
  }

  async function skipMakeupSession() {
    if (!makeupSessionTarget) {
      return
    }

    setSendingCancellationNotice(true)

    try {
      const result = await sendClassSessionCancellationNotice(
        makeupSessionTarget.sessionId
      )

      if (!result.ok) {
        toast({
          title: "Cancellation email not sent",
          description: result.message,
          variant: "error",
        })
        return
      }

      toast({
        title: "Makeup skipped",
        description: result.message,
        variant: "success",
      })
      resetMakeupSessionDecision()
      router.refresh()
    } catch (error) {
      toast({
        title: "Cancellation email not sent",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setSendingCancellationNotice(false)
    }
  }

  async function submitMakeupSession(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!makeupSessionTarget) {
      return
    }

    setCreatingMakeupSession(true)

    try {
      const result = await createMakeupClassSession({
        sourceSessionId: makeupSessionTarget.sessionId,
        sessionDate: makeupDate,
        startTime: makeupStartTime,
        durationMinutes: Number(makeupDurationMinutes),
      })

      if (!result.ok) {
        toast({
          title: "Makeup session not created",
          description: result.message,
          variant: "error",
        })
        return
      }

      toast({
        title: "Makeup session created",
        description: result.message,
        variant: result.warning ? "error" : "success",
      })
      resetMakeupSessionDecision()
      router.refresh()
    } catch (error) {
      toast({
        title: "Makeup session not created",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setCreatingMakeupSession(false)
    }
  }

  function renderAttendanceReview(session: ClassSessionDisplayRecord) {
    return (
      <AttendanceReviewTable
        session={session}
        saveAttendance={saveAttendance}
        program={program}
        disabledReason={attendanceDisabledReason(session)}
        work={attendanceWork.getWork(session.sessionId)}
        onWorkChange={(change) => attendanceWork.update(session.sessionId, change)}
        onDiscard={() => attendanceWork.discard(session.sessionId)}
      />
    )
  }

  return (
    <>
    {/* A card that hides its overflow would trap the sticky attendance bar. The
        holiday theme already avoids that. */}
    <Card ref={cardRef} className="w-full min-w-0 bg-white not-limitmas:overflow-clip dark:bg-black">
      <CardHeader>
        <CardTitle>{program === "cheer" ? "Cheer Practice Sessions" : "Class Sessions"}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {attendanceUnavailableReason ? <p role="status" className="text-sm text-amber-700 dark:text-amber-300">{attendanceUnavailableReason}</p> : null}
        <div className="space-y-4 bg-white dark:bg-black">
          <div className="flex items-center justify-between gap-3 md:hidden">
            <Button
              type="button"
              variant="outline"
              className="h-10 flex-1 justify-between"
              aria-expanded={mobileFiltersOpen}
              aria-controls={filterPanelId}
              onClick={() => setMobileFiltersOpen((current) => !current)}
            >
              <span className="flex items-center gap-2">
                <Search />
                Filters & Sort
              </span>
              <ChevronDown
                className={
                  mobileFiltersOpen
                    ? "rotate-180 transition-transform"
                    : "transition-transform"
                }
              />
            </Button>
          </div>
          <div
            id={filterPanelId}
            className={`${
              mobileFiltersOpen ? "grid" : "hidden"
            } gap-3 md:grid md:grid-cols-2 xl:grid-cols-4`}
          >
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Search
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search sessions"
                  className="pl-8"
                />
              </div>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              From Date
              <Input
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              To Date
              <Input
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              {programLabel}
              <SmartSelect
                value={classFilter}
                onValueChange={setClassFilter}
                options={[
                  { value: "all", label: `All ${programPlural}` },
                  ...classOptions.map((className) => ({
                    value: className,
                    label: className,
                  })),
                ]}
                searchPlaceholder={`Search ${programPlural}...`}
                className={selectControlClassName}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Schedule
              <SmartSelect
                value={scheduleFilter}
                onValueChange={setScheduleFilter}
                options={[
                  { value: "all", label: "All schedules" },
                  ...scheduleOptions,
                ]}
                searchPlaceholder="Search schedules..."
                className={selectControlClassName}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Status
              <SmartSelect
                value={statusFilter}
                onValueChange={setStatusFilter}
                options={[
                  { value: "all", label: "All statuses" },
                  ...statusOptions.map((status) => ({
                    value: status,
                    label: formatSessionStatus(status),
                  })),
                ]}
                className={selectControlClassName}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Attendance
              <SmartSelect
                value={attendanceFilter}
                onValueChange={(value) =>
                  setAttendanceFilter(value as AttendanceFilter)
                }
                options={attendanceFilterOptions}
                className={selectControlClassName}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Sort By
              <div className="flex gap-2">
                <SmartSelect
                  value={sortKey}
                  onValueChange={(value) => {
                    const nextSortKey = value as SortKey
                    setSortKey(nextSortKey)
                    setSortDirection(getDefaultSortDirection(nextSortKey))
                  }}
                  options={sortOptions.map((option) => option.value === "class" ? { ...option, label: programLabel } : option)}
                  className={`${selectControlClassName} min-w-0 flex-1`}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setSortDirection((current) =>
                      current === "asc" ? "desc" : "asc"
                    )
                  }
                >
                  <ArrowUpDown />
                  {sortDirection === "asc" ? "Asc" : "Desc"}
                </Button>
              </div>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                {filteredSessions.length} / {sessions.length} sessions
              </Badge>
              {hasActiveFilters ? (
                <Badge variant="secondary">Filters active</Badge>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={!hasActiveFilters && !hasCustomSort}
              onClick={resetFilters}
            >
              <X />
              Reset
            </Button>
          </div>
        </div>
        {unsavedElsewhere.length ? (
          <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
            <span className="font-medium">Attendance not saved yet:</span>{" "}
            {unsavedElsewhere
              .map((session) => `${session.className}, ${formatDate(session.sessionDate)}`)
              .join("; ")}
            . Open each session and save before you leave this page.
          </p>
        ) : null}
        <UpcomingSessionsPanel
          sessions={upcomingSessions}
          open={upcomingSessionsOpen}
          canCancelSessions={canCancelSessions}
          cancelingSessionId={cancelingSessionId}
          onOpenChange={setUpcomingSessionsOpen}
          onCancelSession={requestCancelSession}
        />
        <div className="space-y-3 lg:hidden">
          {filteredSessions.length ? (
            filteredSessions.map((session) => {
              const isExpanded = visibleExpandedSessionId === session.sessionId
              const attendanceSummary = getAttendanceSummary(session)

              return (
                <div
                  key={session.sessionId}
                  data-session-row={session.sessionId}
                  className={`rounded-lg border p-3 ${sessionScrollMargin}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium">
                        {formatDate(session.sessionDate)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {getSessionTime(session)}
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {!isExpanded && attendanceWork.getWork(session.sessionId).dirty ? (
                        <Badge variant="warning">Not saved yet</Badge>
                      ) : null}
                      <Badge variant={getSessionStatusVariant(session.status)}>
                        {formatSessionStatus(session.status)}
                      </Badge>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                    <div>
                      <div className="text-xs font-medium text-muted-foreground">
                        {programLabel}
                      </div>
                      <div>{session.className}</div>
                    </div>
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
                        Attendance
                      </div>
                      <div>
                        {attendanceSummary.reviewed} / {attendanceSummary.total}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <Button
                      type="button"
                      size="lg"
                      variant={isExpanded ? "secondary" : "outline"}
                      className="py-3 flex-1"
                      aria-expanded={isExpanded}
                      onClick={() => toggleSession(session.sessionId)}
                    >
                      <ClipboardCheck />
                      {isExpanded ? "Close Review" : "Review Attendance"}
                      <ChevronDown
                        className={
                          isExpanded
                            ? "rotate-180 transition-transform"
                            : "transition-transform"
                        }
                      />
                    </Button>
                  </div>
                  {isExpanded ? (
                    <div className="mt-3">
                      {renderAttendanceReview(session)}
                    </div>
                  ) : null}
                </div>
              )
            })
          ) : (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              No {program === "cheer" ? "cheer practice" : "class"} sessions match the current filters.
            </div>
          )}
        </div>
        <div className="hidden lg:block">
          <Table containerClassName="overflow-visible">
          <TableHeader>
            <TableRow>
              <TableHead>
                <SortHeaderButton
                  sortKey="date"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={updateSort}
                >
                  Session
                </SortHeaderButton>
              </TableHead>
              <TableHead>
                <SortHeaderButton
                  sortKey="class"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={updateSort}
                >
                  {programLabel}
                </SortHeaderButton>
              </TableHead>
              <TableHead>
                <SortHeaderButton
                  sortKey="schedule"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={updateSort}
                >
                  Schedule
                </SortHeaderButton>
              </TableHead>
              <TableHead>
                <SortHeaderButton
                  sortKey="status"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={updateSort}
                >
                  Status
                </SortHeaderButton>
              </TableHead>
              <TableHead>
                <SortHeaderButton
                  sortKey="expected"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={updateSort}
                >
                  Expected
                </SortHeaderButton>
              </TableHead>
              <TableHead className="text-right">
                <SortHeaderButton
                  sortKey="reviewed"
                  activeSortKey={sortKey}
                  sortDirection={sortDirection}
                  align="right"
                  onSort={updateSort}
                >
                  Attendance
                </SortHeaderButton>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSessions.length ? (
              filteredSessions.map((session) => {
                const isExpanded = visibleExpandedSessionId === session.sessionId
                const attendanceSummary = getAttendanceSummary(session)

                return (
                  <React.Fragment key={session.sessionId}>
                    <TableRow
                      data-session-row={session.sessionId}
                      aria-expanded={isExpanded}
                      className={`cursor-pointer ${sessionScrollMargin}`}
                      onClick={(event) => {
                        if (shouldIgnoreRowClick(event)) {
                          return
                        }

                        toggleSession(session.sessionId)
                      }}
                    >
                      <TableCell>
                        <div className="font-medium">
                          {formatDate(session.sessionDate)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {getSessionTime(session)}
                        </div>
                        {!isExpanded && attendanceWork.getWork(session.sessionId).dirty ? (
                          <Badge variant="warning" className="mt-1">Not saved yet</Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-normal">{session.className}</TableCell>
                      <TableCell className="whitespace-normal">{getScheduleDisplay(session)}</TableCell>
                      <TableCell>
                        <Badge variant={getSessionStatusVariant(session.status)}>
                          {formatSessionStatus(session.status)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {session.expectedAthletes.length} expected
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-3">
                          <span className="text-xs text-muted-foreground">
                            {attendanceSummary.reviewed} /{" "}
                            {attendanceSummary.total}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant={isExpanded ? "secondary" : "outline"}
                            aria-expanded={isExpanded}
                            onClick={() => toggleSession(session.sessionId)}
                          >
                            <ClipboardCheck />
                            {isExpanded ? "Close" : "Review"}
                            <ChevronDown
                              className={
                                isExpanded
                                  ? "rotate-180 transition-transform"
                                  : "transition-transform"
                              }
                            />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    {isExpanded ? (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="whitespace-normal bg-muted/30 p-4"
                        >
                          {renderAttendanceReview(session)}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </React.Fragment>
                )
              })
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">
                  No {program === "cheer" ? "cheer practice" : "class"} sessions match the current filters.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
    <Dialog
      open={Boolean(cancelSessionTarget)}
      onOpenChange={(open) => {
        if (!open && !cancelingSessionId) {
          setCancelSessionTarget(null)
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel Class Session</DialogTitle>
          <DialogDescription>
            This will mark the session canceled. Parents will be emailed after
            you decide whether to create a makeup session.
          </DialogDescription>
        </DialogHeader>
        {cancelSessionTarget ? (
          <div className="rounded-lg border bg-muted/30 p-3 text-sm">
            <div className="font-medium">{cancelSessionTarget.className}</div>
            <div className="mt-1 text-muted-foreground">
              {formatDate(cancelSessionTarget.sessionDate)} -{" "}
              {getSessionTime(cancelSessionTarget)}
            </div>
            <div className="mt-3 grid gap-2 md:gap-8 sm:grid-cols-2">
              <div>
                <div className="text-xs font-medium text-muted-foreground">
                  Schedule
                </div>
                <div>{getScheduleDisplay(cancelSessionTarget)}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-muted-foreground">
                  Parent emails
                </div>
                <div>{getParentEmailCount(cancelSessionTarget)}</div>
              </div>
            </div>
          </div>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={Boolean(cancelingSessionId)}
            onClick={() => setCancelSessionTarget(null)}
          >
            Keep Session
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={Boolean(cancelingSessionId)}
            onClick={confirmCancelSession}
          >
            <Ban />
            {cancelingSessionId ? "Canceling" : "Cancel Session"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog
      open={Boolean(makeupSessionTarget)}
      onOpenChange={() => {}}
    >
      <DialogContent showCloseButton={false}>
        <form onSubmit={submitMakeupSession} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Create Makeup Session?</DialogTitle>
            <DialogDescription>
              Add a scheduled makeup class, or skip to email cancellation-only
              details.
            </DialogDescription>
          </DialogHeader>
          {makeupSessionTarget ? (
            <div className="rounded-lg border bg-muted/30 p-3 text-sm">
              <div className="font-medium">{makeupSessionTarget.className}</div>
              <div className="mt-1 text-muted-foreground">
                Canceled session: {formatDate(makeupSessionTarget.sessionDate)} -{" "}
                {getSessionTime(makeupSessionTarget)}
              </div>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Date
              <Input
                type="date"
                min={todayDateKey}
                value={makeupDate}
                required
                disabled={creatingMakeupSession || sendingCancellationNotice}
                onChange={(event) => setMakeupDate(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Start Time
              <Input
                type="time"
                value={makeupStartTime}
                required
                disabled={creatingMakeupSession || sendingCancellationNotice}
                onChange={(event) => setMakeupStartTime(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground sm:col-span-2">
              Duration (minutes)
              <Input
                type="number"
                min={15}
                max={480}
                step={15}
                value={makeupDurationMinutes}
                required
                disabled={creatingMakeupSession || sendingCancellationNotice}
                onChange={(event) =>
                  setMakeupDurationMinutes(event.target.value)
                }
              />
            </label>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={creatingMakeupSession || sendingCancellationNotice}
              onClick={skipMakeupSession}
            >
              {sendingCancellationNotice ? "Sending" : "Skip"}
            </Button>
            <Button
              type="submit"
              disabled={creatingMakeupSession || sendingCancellationNotice}
            >
              <CalendarDays />
              {creatingMakeupSession ? "Creating" : "Create Makeup"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    </>
  )
}

export { SessionReview as ClassSessionReview }
