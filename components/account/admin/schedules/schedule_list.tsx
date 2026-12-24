"use client"

import * as React from "react"
import { X } from "lucide-react"

import {
  FilterChip,
  FilterDot,
  ListPager,
  ListSearch,
} from "@/components/account/admin/list_controls"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SmartSelect } from "@/components/ui/smart-select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

import { ScheduleActionsMenu } from "./schedule_actions_menu"
import { RowFlags, RowRoster, RowStatusBadge, RowTime } from "./schedule_cells"
import { ScheduleCoachPicker } from "./schedule_coach_picker"
import {
  isFull,
  matchesRowSearch,
  needsCoach,
  type ScheduleKind,
  type ScheduleRow,
} from "./schedule_rows"
import type { ScheduleCoaching } from "./use_schedule_coaches"

const pageSize = 25

const copy = {
  class: {
    title: "Class schedule",
    program: "Class",
    allPrograms: "All classes",
    searchPrograms: "Search classes...",
    search: "Class, day, coach, or athlete",
  },
  cheer: {
    title: "Cheer schedule",
    program: "Team",
    allPrograms: "All teams",
    searchPrograms: "Search teams...",
    search: "Team, day, or coach",
  },
} as const

const statusChips = [
  { value: "all", label: "All", dotClassName: null, matches: () => true },
  {
    value: "active",
    label: "Active",
    dotClassName: "bg-emerald-500",
    matches: (row: ScheduleRow) => row.isActive,
  },
  {
    value: "inactive",
    label: "Inactive",
    dotClassName: "bg-muted-foreground",
    matches: (row: ScheduleRow) => !row.isActive,
  },
  { value: "full", label: "Full", dotClassName: "bg-amber-500", matches: isFull },
  { value: "no_coach", label: "No coach", dotClassName: "bg-amber-500", matches: needsCoach },
] as const

type StatusChip = (typeof statusChips)[number]["value"]

type RowActions = {
  busyId: string | null
  onEdit: (row: ScheduleRow) => void
  onActiveChange: (row: ScheduleRow, isActive: boolean) => void
  onDelete: (row: ScheduleRow) => void
}

function RowMenu({
  row,
  busyId,
  onEdit,
  onActiveChange,
  onDelete,
}: RowActions & { row: ScheduleRow }) {
  return (
    <ScheduleActionsMenu
      row={row}
      saving={busyId === row.scheduleId}
      disabled={Boolean(busyId)}
      onEdit={() => onEdit(row)}
      onActiveChange={(isActive) => onActiveChange(row, isActive)}
      onDelete={() => onDelete(row)}
    />
  )
}

/** One schedule on phones and tablets, where the table does not fit. */
function ScheduleCard({
  row,
  coaches,
  ...actions
}: RowActions & { row: ScheduleRow; coaches: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-background p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{row.programName}</div>
          <div className="text-xs text-muted-foreground">{row.scheduleLabel}</div>
        </div>
        <div className="-mt-1 -mr-1">
          <RowMenu row={row} {...actions} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <RowStatusBadge row={row} />
        <RowFlags row={row} />
      </div>
      <dl className="grid grid-cols-2 gap-3">
        {coaches ? (
          <div className="min-w-0">
            <dt className="mb-1 text-xs font-medium text-muted-foreground">Coaches</dt>
            <dd>{coaches}</dd>
          </div>
        ) : null}
        {row.roster ? (
          <div className="min-w-0">
            <dt className="mb-1 text-xs font-medium text-muted-foreground">Enrolled</dt>
            <dd>
              <RowRoster row={row} />
            </dd>
          </div>
        ) : null}
      </dl>
    </li>
  )
}

/**
 * Class or cheer schedules in day and time order, with who coaches each one.
 * Mirrors the enrollments list: search and a program filter on top, then
 * status chips over a table, or cards where the table does not fit.
 */
export function ScheduleList({
  kind,
  heading,
  emptyMessage,
  rows,
  coaching,
  query,
  onQueryChange,
  addAction,
  seasonPicker,
  ...actions
}: RowActions & {
  kind: ScheduleKind
  /** Names the times listed, such as the season they belong to. */
  heading: string
  emptyMessage: string
  rows: ScheduleRow[]
  coaching: ScheduleCoaching
  query: string
  onQueryChange: (query: string) => void
  addAction: React.ReactNode
  seasonPicker?: React.ReactNode
}) {
  const text = copy[kind]
  const [selectedProgramId, setProgramId] = React.useState("all")
  const [status, setStatus] = React.useState<StatusChip>("all")
  const [page, setPage] = React.useState(0)
  const [pickingCoachesId, setPickingCoachesId] = React.useState<string | null>(null)

  // Another season is another list, so start it from the top.
  const [listedHeading, setListedHeading] = React.useState(heading)
  if (listedHeading !== heading) {
    setListedHeading(heading)
    setPage(0)
  }

  const programNames = new Map<string, string>()
  for (const row of rows) {
    if (row.programId) programNames.set(row.programId, row.programName)
  }
  const programOptions = [...programNames]
    .map(([value, label]) => ({ value, label }))
    .sort((first, second) => first.label.localeCompare(second.label))
  // A class may have no times in the season being shown.
  const programId = programOptions.some((option) => option.value === selectedProgramId)
    ? selectedProgramId
    : "all"

  const matching = rows.filter(
    (row) => (programId === "all" || row.programId === programId) && matchesRowSearch(row, query)
  )
  const chips = statusChips.filter(
    ({ value }) =>
      (value !== "full" || kind === "class") && (value !== "no_coach" || coaching.available)
  )
  const chip = chips.find(({ value }) => value === status) ?? chips[0]
  const filtered = matching.filter(
    // Under "No coach", picking the first coach would close the list on the second.
    (row) => chip.matches(row) || row.scheduleId === pickingCoachesId
  )

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount - 1)
  const visible = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  const isFiltered = Boolean(query.trim()) || programId !== "all" || status !== "all"

  function clearFilters() {
    onQueryChange("")
    setProgramId("all")
    setStatus("all")
    setPage(0)
  }

  function renderCoaches(row: ScheduleRow) {
    return coaching.available ? (
      <ScheduleCoachPicker
        row={row}
        coaches={coaching.coaches}
        limitsCoaches={coaching.limitsCoaches}
        onOpenChange={(open) => setPickingCoachesId(open ? row.scheduleId : null)}
        onChange={(coachUserId, assigned) =>
          coaching.setCoach({ program: kind, scheduleId: row.scheduleId, coachUserId, assigned })
        }
      />
    ) : null
  }

  return (
    <Card className="w-full bg-white dark:bg-black">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>{text.title}</CardTitle>
          {addAction}
        </div>
        <CardDescription>
          {!coaching.available
            ? "Apply the dashboard migration to start assigning coaches to schedules."
            : coaching.limitsCoaches
              ? "Coaches see and take attendance only for the schedules assigned to them. Admins and owners see everything."
              : "No coaches are assigned yet, so every coach sees every session. Once you assign one, coaches see only their own schedules."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <ListSearch
            label={`Search ${text.title.toLowerCase()}`}
            value={query}
            placeholder={text.search}
            onChange={(value) => {
              onQueryChange(value)
              setPage(0)
            }}
          />
          <SmartSelect
            aria-label={text.program}
            value={programId}
            onValueChange={(value) => {
              setProgramId(value)
              setPage(0)
            }}
            options={[{ value: "all", label: text.allPrograms }, ...programOptions]}
            searchPlaceholder={text.searchPrograms}
            className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm sm:w-56"
          />
          {isFiltered ? (
            <Button type="button" variant="ghost" size="sm" className="self-start sm:self-auto" onClick={clearFilters}>
              <X />
              Clear filters
            </Button>
          ) : null}
        </div>

        {seasonPicker}

        <section aria-labelledby="schedule-times" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 id="schedule-times" className="font-semibold">
              {heading}
            </h3>
            <p aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
              {filtered.length === rows.length
                ? filtered.length.toLocaleString()
                : `${filtered.length.toLocaleString()} of ${rows.length.toLocaleString()}`}
              {rows.length === 1 ? " schedule" : " schedules"}
            </p>
          </div>
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
            {chips.map(({ value, label, dotClassName, matches }) => {
              const count = matching.filter(matches).length

              return (
                <FilterChip
                  key={value}
                  active={status === value}
                  label={label}
                  count={count}
                  marker={dotClassName ? <FilterDot className={dotClassName} empty={!count} /> : null}
                  onClick={() => {
                    setStatus(status === value ? "all" : value)
                    setPage(0)
                  }}
                />
              )
            })}
          </div>
          {visible.length ? (
            <>
              <ul className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:hidden">
                {visible.map((row) => (
                  <ScheduleCard key={row.scheduleId} row={row} coaches={renderCoaches(row)} {...actions} />
                ))}
              </ul>
              <div className="hidden rounded-md border xl:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{text.program}</TableHead>
                      <TableHead>Time</TableHead>
                      {/* A set width, so the open coach list stays put as names are added. */}
                      {coaching.available ? <TableHead className="w-1/3">Coaches</TableHead> : null}
                      {kind === "class" ? <TableHead>Enrolled</TableHead> : null}
                      <TableHead>Status</TableHead>
                      <TableHead>
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((row) => (
                      <TableRow key={row.scheduleId}>
                        <TableCell className="min-w-48 font-medium whitespace-normal">
                          {row.programName}
                        </TableCell>
                        <TableCell>
                          <RowTime row={row} />
                        </TableCell>
                        {coaching.available ? (
                          <TableCell className="min-w-48 whitespace-normal">
                            {renderCoaches(row)}
                          </TableCell>
                        ) : null}
                        {kind === "class" ? (
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <RowRoster row={row} />
                              <RowFlags row={row} />
                            </div>
                          </TableCell>
                        ) : null}
                        <TableCell>
                          <RowStatusBadge row={row} />
                        </TableCell>
                        <TableCell className="text-right">
                          <RowMenu row={row} {...actions} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          ) : (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              {rows.length ? "No schedules match these filters." : emptyMessage}
            </p>
          )}
          <ListPager page={currentPage} pageCount={pageCount} onPageChange={setPage} />
        </section>
      </CardContent>
    </Card>
  )
}
