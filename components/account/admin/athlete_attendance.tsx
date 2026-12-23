"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { CalendarDays, CalendarPlus, CircleHelp, X } from "lucide-react"
import { saveAttendanceSeason } from "@/app/actions/attendance"
import { absenceLimits, attendanceLabels, categoryLabels, normalizeAttendanceStatus, selectAttendanceSeason, summarizeAthleteAttendance, type AbsenceTotals, type AthleteAttendanceData, type AthleteAttendanceSummary, type AttendanceSeason } from "@/lib/account/attendance"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { SmartSelect } from "@/components/ui/smart-select"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { AccountSectionHeader } from "@/components/account/dashboard_navigation"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { AthleteAttendanceTable, AttendanceStandingBadge } from "@/components/account/admin/athlete_attendance_table"
import { formatSessionDate } from "@/lib/account/session_presentation"
import { organizationTimeZone } from "@/lib/date_keys"
import { matchesSearchQuery } from "@/lib/search-text"
import { cn } from "@/lib/utils"

const pageSize = 25

const standingFilters = [
  { value: "over-limit", label: "Over limit", dotClassName: "bg-destructive" },
  { value: "at-limit", label: "At limit", dotClassName: "bg-amber-500" },
  { value: "approaching", label: "Approaching limit", dotClassName: "bg-amber-500" },
  { value: "incomplete", label: "Missing marks", dotClassName: "bg-muted-foreground" },
] as const
type StandingFilter = "all" | (typeof standingFilters)[number]["value"]

function parseStandingFilter(value: string | null): StandingFilter {
  return standingFilters.find((filter) => filter.value === value)?.value ?? "all"
}

function matchesStanding(athlete: AthleteAttendanceSummary, filter: StandingFilter) {
  if (filter === "all") return true
  return filter === "incomplete" ? athlete.incomplete > 0 : athlete.standing === filter
}

/** Keeps the view in the address bar, so Back and shared links restore it. */
function updateUrl(values: Partial<Record<"q" | "team" | "filter" | "season" | "athlete", string | null>>) {
  const params = new URLSearchParams(window.location.search)
  for (const [key, value] of Object.entries(values)) {
    if (value && value !== "all") params.set(key, value)
    else params.delete(key)
  }
  const query = params.toString()
  window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`)
}

function SeasonEditor({ season, ready, onSaved }: { season?: AttendanceSeason; ready: boolean; onSaved: (id: string) => void }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(season?.name ?? "")
  const [startsOn, setStartsOn] = useState(season?.startsOn ?? "")
  const [endsOn, setEndsOn] = useState(season?.endsOn ?? "")
  const [error, setError] = useState("")
  const [saving, startTransition] = useTransition()
  return <Dialog open={open} onOpenChange={(value) => { if (!saving) { setOpen(value); setError("") } }}>
    <DialogTrigger asChild><Button variant="outline" disabled={!ready}>{season ? <CalendarDays /> : <CalendarPlus />}{season ? "Edit season" : "Add season"}</Button></DialogTrigger>
    <DialogContent><DialogHeader><DialogTitle>{season ? "Edit attendance season" : "Add attendance season"}</DialogTitle><DialogDescription>Absence allowances apply within these dates. Changing dates recalculates totals from saved attendance. Seasons cannot overlap.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); startTransition(async () => {
        try {
          const result = await saveAttendanceSeason({ id: season?.id, name, startsOn, endsOn })
          if (!result.ok || !result.id) { setError(result.message); return }
          onSaved(result.id); setOpen(false); router.refresh()
        } catch { setError("The season could not be saved. Please try again.") }
      }) }}>
        <label className="block space-y-1 text-sm font-medium">Season name<Input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. 2026–2027 Cheer" disabled={saving} /></label>
        <label className="block space-y-1 text-sm font-medium">Start date<Input type="date" required value={startsOn} onChange={(event) => setStartsOn(event.target.value)} disabled={saving} /></label>
        <label className="block space-y-1 text-sm font-medium">End date<Input type="date" required min={startsOn || undefined} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} disabled={saving} /></label>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button><Button disabled={saving}>{saving ? "Saving…" : "Save season"}</Button></div>
      </form>
    </DialogContent>
  </Dialog>
}

function Totals({ totals, applies, category }: { totals: AbsenceTotals; applies: boolean; category: string }) {
  return <div className="rounded-lg border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{category}</h3><AttendanceStandingBadge standing={totals.standing} /></div>
    <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
      <p>Excused: <strong>{totals.excused}{applies ? ` / ${absenceLimits.excused}` : ""}</strong></p>
      <p>Unexcused: <strong>{totals.unexcused}{applies ? ` / ${absenceLimits.unexcused}` : ""}</strong></p>
      <p className="text-muted-foreground">Present: {totals.present}</p><p className="text-muted-foreground">Late: {totals.late}</p>
    </div>
    {totals.incomplete ? <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{totals.incomplete} attendance marks missing</p> : null}
  </div>
}

function AttendancePolicy() {
  return <p className="text-xs leading-5 text-muted-foreground">Cheer and gymnastics have separate allowances of {absenceLimits.excused} excused and {absenceLimits.unexcused} unexcused absences. Recreational athletes are tracked without these limits. Missing marks, canceled sessions and optional makeup sessions do not consume allowances. A makeup does not erase a saved absence.</p>
}

function AthleteDetails({ athlete, data, season }: { athlete: AthleteAttendanceSummary; data: AthleteAttendanceData; season: AttendanceSeason }) {
  // The policy covers exactly the season's cheer athletes.
  const hasCheer = athlete.policyApplies
  return <>
    <DialogHeader><DialogTitle>{athlete.name}</DialogTitle><DialogDescription>{season.name} · {formatSessionDate(season.startsOn)} to {formatSessionDate(season.endsOn)}</DialogDescription></DialogHeader>
    <div className="flex flex-wrap gap-3 text-sm"><span>{athlete.parentName}</span>{athlete.parentEmail ? <a className="underline" href={`mailto:${athlete.parentEmail}`}>{athlete.parentEmail}</a> : null}{athlete.parentPhone ? <a className="underline" href={`tel:${athlete.parentPhone}`}>{athlete.parentPhone}</a> : null}</div>
    <div className={`grid gap-3${hasCheer ? " sm:grid-cols-2" : ""}`}>{hasCheer ? <Totals category="Cheer practices" totals={athlete.totals.cheer} applies={athlete.policyApplies} /> : null}<Totals category="Gymnastics / tumbling" totals={athlete.totals.gymnastics} applies={athlete.policyApplies} /></div>
    {athlete.history.some((event) => event.category === "other") ? <Totals category="Other classes · tracking only" totals={athlete.totals.other} applies={false} /> : null}
    <AttendancePolicy />
    <h3 className="font-semibold">Attendance history</h3>
    {athlete.history.length ? <div className="space-y-3">{athlete.history.map((event) => {
      const status = normalizeAttendanceStatus(event.status)
      return <div key={`${event.category}:${event.sessionId}`} className="rounded-lg border p-3 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">{event.date} · {event.programName}</p><p className="text-xs text-muted-foreground">{categoryLabels[event.category]}{event.isMakeup ? " · Optional makeup" : ""}</p></div><Badge variant={!status ? "warning" : status === "absent" ? "destructive" : "outline"}>{status ? attendanceLabels[status] : "Not recorded"}</Badge></div>
        {event.notes ? <p className="mt-2 whitespace-pre-wrap break-words">{event.notes}</p> : null}
        {event.reviewedAt ? <p className="mt-2 text-xs text-muted-foreground">Reviewed by {event.reviewedBy ? data.reviewers[event.reviewedBy] ?? "Staff member" : "Former staff member"} · {new Date(event.reviewedAt).toLocaleString("en-US", { timeZone: organizationTimeZone })}</p> : null}
        <Link className="mt-2 inline-block text-xs font-medium underline" href={`/account/admin/sessions?kind=${event.category === "cheer" ? "cheer" : "class"}&session=${encodeURIComponent(event.sessionId)}`}>Review session attendance</Link>
      </div>
    })}</div> : <p className="text-sm text-muted-foreground">No attendance records or assigned past sessions in this season.</p>}
  </>
}

function StandingFilterChips({ athletes, active, onSelect }: { athletes: AthleteAttendanceSummary[]; active: StandingFilter; onSelect: (filter: StandingFilter) => void }) {
  return (
    <div role="group" aria-label="Filter by attendance standing" className="flex flex-wrap gap-2">
      {[{ value: "all", label: "All", dotClassName: null } as const, ...standingFilters].map(({ value, label, dotClassName }) => {
        const count = athletes.filter((athlete) => matchesStanding(athlete, value)).length

        return (
          <Button
            key={value}
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={active === value}
            className={cn(active === value && "border-primary bg-muted dark:border-primary dark:bg-muted")}
            onClick={() => onSelect(active === value ? "all" : value)}
          >
            {dotClassName ? <span aria-hidden="true" className={cn("size-2 rounded-full", count ? dotClassName : "bg-border")} /> : null}
            {label}
            <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
          </Button>
        )
      })}
    </div>
  )
}

export function AthleteAttendance({ data }: { data: AthleteAttendanceData }) {
  // Read once: after this, the controls own the view and write it back to the URL.
  const params = useSearchParams()
  const [linkedAthleteId] = useState(() => params.get("athlete"))
  const [seasonId, setSeasonId] = useState(() => params.get("season") ?? "")
  const [search, setSearch] = useState(() => params.get("q") ?? "")
  const [programKey, setProgramKey] = useState(() => params.get("team") ?? "all")
  const [standing, setStanding] = useState(() => parseStandingFilter(params.get("filter")))
  const [page, setPage] = useState<number | null>(null)
  const [expandedId, setExpandedId] = useState(linkedAthleteId)
  const [historyId, setHistoryId] = useState(linkedAthleteId)

  const season = data.seasons.find((season) => season.id === seasonId) ?? selectAttendanceSeason(data.seasons, data.today)
  const summaries = useMemo(() => season ? summarizeAthleteAttendance(data, season) : [], [data, season])
  const programOptions = useMemo(() => {
    const programs = new Map(summaries.flatMap((athlete) => athlete.programs.map((program) => [program.key, program] as const)))
    return [...programs.values()]
      .map((program) => ({ value: program.key, label: `${categoryLabels[program.category]} · ${program.name}` }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [summaries])
  // A team from another season, or an old link, would otherwise hide everyone.
  const program = programOptions.some((option) => option.value === programKey) ? programKey : "all"
  const matching = summaries.filter((athlete) =>
    matchesSearchQuery([athlete.name, athlete.parentName, athlete.parentEmail, ...athlete.programs.map((program) => program.name)].filter(Boolean).join(" "), search)
      && (program === "all" || athlete.programs.some(({ key }) => key === program)))
  const filtered = matching.filter((athlete) => matchesStanding(athlete, standing))
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  // Until someone pages or filters, show the page holding a linked athlete.
  const linkedPage = Math.max(0, Math.floor(filtered.findIndex((athlete) => athlete.id === linkedAthleteId) / pageSize))
  const currentPage = Math.min(page ?? linkedPage, pageCount - 1)
  const visible = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  const historyAthlete = summaries.find((athlete) => athlete.id === historyId)
  const isFiltered = Boolean(search.trim()) || program !== "all" || standing !== "all"

  function selectSeason(id: string) {
    setSeasonId(id)
    setPage(0)
    updateUrl({ season: id })
  }

  function selectStanding(filter: StandingFilter) {
    setStanding(filter)
    setPage(0)
    updateUrl({ filter })
  }

  function showHistory(athleteId: string | null) {
    setHistoryId(athleteId)
    updateUrl({ athlete: athleteId })
  }

  function clearFilters() {
    setSearch("")
    setProgramKey("all")
    setStanding("all")
    setPage(0)
    updateUrl({ q: null, team: null, filter: null })
  }

  const route = adminDashboardRoutes.athletes

  return <>
    <AccountSectionHeader
      title={route.title}
      description={route.description}
      icon={route.icon}
      backLabel="Dashboard"
      actions={<div className="flex gap-2">
        {season ? <SeasonEditor key={season.id} season={season} ready={data.seasonsReady} onSaved={selectSeason} /> : null}
        <SeasonEditor ready={data.seasonsReady} onSaved={selectSeason} />
      </div>}
    />
    {data.notices.map((notice) => <p role="alert" key={notice} className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">{notice}</p>)}
    {!season ? <Card><CardContent className="py-8"><h2 className="text-lg font-semibold">Set up an attendance season</h2><p className="mt-2 text-sm text-muted-foreground">Add the season’s start and end dates to calculate each athlete’s allowance. Existing attendance will be included automatically.</p></CardContent></Card> : (
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Input
              type="search"
              aria-label="Search athletes"
              placeholder="Athlete, parent, or program"
              className="sm:w-64"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(0); updateUrl({ q: event.target.value.trim() }) }}
            />
            <SmartSelect
              aria-label="Team or class"
              className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm sm:w-64"
              value={program}
              onValueChange={(value) => { setProgramKey(value); setPage(0); updateUrl({ team: value }) }}
              options={[{ value: "all", label: "All teams and classes" }, ...programOptions]}
              searchPlaceholder="Search teams and classes..."
              emptyMessage="No team or class found."
            />
            <SmartSelect
              aria-label="Attendance season"
              className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm sm:w-52"
              value={season.id}
              onValueChange={selectSeason}
              options={data.seasons.map((season) => ({ value: season.id, label: season.name }))}
            />
            <Popover>
              <PopoverTrigger asChild><Button type="button" variant="ghost" size="sm" className="self-start sm:self-auto"><CircleHelp />How limits work</Button></PopoverTrigger>
              <PopoverContent align="start" className="w-80 space-y-2">
                <p className="text-sm font-medium">{season.name}</p>
                <p className="text-xs leading-5 text-muted-foreground">{formatSessionDate(season.startsOn)} to {formatSessionDate(season.endsOn)}. Counts include sessions through {formatSessionDate(data.today)}.</p>
                <AttendancePolicy />
              </PopoverContent>
            </Popover>
          </div>
          <StandingFilterChips athletes={matching} active={standing} onSelect={selectStanding} />
          <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <p aria-live="polite" className="tabular-nums">{filtered.length.toLocaleString()} of {summaries.length.toLocaleString()} athletes, most urgent first</p>
            {isFiltered ? <Button type="button" variant="ghost" size="sm" onClick={clearFilters}><X />Clear filters</Button> : null}
          </div>
          {visible.length ? (
            <AthleteAttendanceTable
              athletes={visible}
              expandedId={expandedId}
              onToggle={(athleteId) => setExpandedId((current) => current === athleteId ? null : athleteId)}
              onViewHistory={showHistory}
            />
          ) : <p className="py-8 text-center text-sm text-muted-foreground">{summaries.length ? "No athletes match these filters." : "No athletes yet."}</p>}
          {pageCount > 1 ? (
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground tabular-nums">Page {currentPage + 1} of {pageCount}</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
                <Button type="button" variant="outline" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    )}
    <Dialog open={Boolean(historyAthlete && season)} onOpenChange={(open) => { if (!open) showHistory(null) }}><DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">{historyAthlete && season ? <AthleteDetails athlete={historyAthlete} data={data} season={season} /> : null}</DialogContent></Dialog>
  </>
}
