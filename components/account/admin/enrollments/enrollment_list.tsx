"use client"

import * as React from "react"
import { Check, Search, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { SmartSelect } from "@/components/ui/smart-select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"

import { EnrollmentActionsMenu } from "./enrollment_actions_menu"
import {
  RowAthlete,
  RowContract,
  RowFlags,
  RowParent,
  RowPayment,
  RowProgram,
  RowRequested,
  RowStatusBadge,
} from "./enrollment_cells"
import { matchesRowSearch, sortByOldestRequest, type EnrollmentRow } from "./enrollment_rows"

const pageSize = 25

const copy = {
  class: {
    title: "Class enrollments",
    program: "Class",
    allPrograms: "All classes",
    searchPrograms: "Search classes...",
    search: "Athlete, parent, class, or phone",
    empty: "No class enrollments yet.",
  },
  cheer: {
    title: "Cheer enrollments",
    program: "Team",
    allPrograms: "All teams",
    searchPrograms: "Search teams...",
    search: "Athlete, parent, team, or phone",
    empty: "No cheer enrollments yet.",
  },
} as const

const statusChips = [
  { value: "all", label: "All", dotClassName: null },
  { value: "active", label: "Active", dotClassName: "bg-emerald-500" },
  { value: "approved", label: "Approved", dotClassName: "bg-emerald-500" },
  { value: "inactive", label: "Overdue", dotClassName: "bg-destructive" },
  { value: "denied", label: "Denied", dotClassName: "bg-muted-foreground" },
  { value: "canceled", label: "Canceled", dotClassName: "bg-muted-foreground" },
] as const

type StatusChip = (typeof statusChips)[number]["value"]

type RowActions = {
  busyId: string | null
  onReassign: (row: EnrollmentRow) => void
  onStatusChange: (row: EnrollmentRow, status: string) => void
}

function RowMenu({ row, busyId, onReassign, onStatusChange }: RowActions & { row: EnrollmentRow }) {
  return (
    <EnrollmentActionsMenu
      row={row}
      saving={busyId === row.enrollmentId}
      disabled={Boolean(busyId)}
      onReassign={() => onReassign(row)}
      onStatusChange={(status) => onStatusChange(row, status)}
    />
  )
}

function DecisionButtons({
  row,
  busyId,
  onStatusChange,
  size,
}: Omit<RowActions, "onReassign"> & { row: EnrollmentRow; size: "sm" | "lg" }) {
  return (
    <>
      <Button
        type="button"
        size={size}
        disabled={Boolean(busyId)}
        onClick={() => onStatusChange(row, "approved")}
      >
        <Check />
        Approve
      </Button>
      <Button
        type="button"
        size={size}
        variant="destructive"
        disabled={Boolean(busyId)}
        onClick={() => onStatusChange(row, "denied")}
      >
        <X />
        Deny
      </Button>
    </>
  )
}

/** One enrollment on phones and tablets, where the table does not fit. */
function EnrollmentCard({
  row,
  children,
  badges,
  requested,
  ...actions
}: RowActions & {
  row: EnrollmentRow
  badges: React.ReactNode
  requested: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-background p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{row.athleteName}</div>
          <RowProgram row={row} />
        </div>
        <div className="-mt-1 -mr-1">
          <RowMenu row={row} {...actions} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 empty:hidden">{badges}</div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <dt className="text-xs font-medium text-muted-foreground">Parent</dt>
          <dd>
            <RowParent row={row} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs font-medium text-muted-foreground">Requested</dt>
          <dd>{requested}</dd>
        </div>
      </dl>
      {children}
    </li>
  )
}

const cardGridClassName = "grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:hidden"

/** Requests waiting on a decision, longest wait first. */
function ReviewQueue({
  rows,
  total,
  today,
  programLabel,
  ...actions
}: RowActions & {
  rows: EnrollmentRow[]
  /** Requests before searching and filtering. */
  total: number
  today: string
  programLabel: string
}) {
  if (!total) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Check className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        No requests are waiting for review.
      </p>
    )
  }

  return (
    <section
      aria-labelledby="enrollments-needing-review"
      className="space-y-3 rounded-lg border border-amber-300/60 bg-amber-50/70 p-3 dark:border-amber-800 dark:bg-amber-950/20"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id="enrollments-needing-review" className="font-semibold">
          Needs review
        </h3>
        <p className="text-xs text-muted-foreground tabular-nums">
          {rows.length === total ? total : `${rows.length} of ${total}`}
          {total === 1 ? " request" : " requests"}, longest wait first
        </p>
      </div>
      {rows.length ? (
        <>
          <ul className={cardGridClassName}>
            {rows.map((row) => (
              <EnrollmentCard
                key={row.enrollmentId}
                row={row}
                badges={
                  <>
                    <RowFlags row={row} />
                    {row.payment ? <RowPayment row={row} /> : null}
                  </>
                }
                requested={<RowRequested row={row} today={today} />}
                {...actions}
              >
                <div className="grid grid-cols-2 gap-2">
                  <DecisionButtons row={row} size="lg" {...actions} />
                </div>
              </EnrollmentCard>
            ))}
          </ul>
          <div className="hidden rounded-md border bg-background xl:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Athlete</TableHead>
                  <TableHead>Parent</TableHead>
                  <TableHead>{programLabel}</TableHead>
                  <TableHead>Requested</TableHead>
                  <TableHead className="text-right">Decision</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.enrollmentId}>
                    <TableCell>
                      <RowAthlete row={row} />
                    </TableCell>
                    <TableCell>
                      <RowParent row={row} />
                    </TableCell>
                    <TableCell className="min-w-48 whitespace-normal">
                      <RowProgram row={row} />
                      <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
                        <RowFlags row={row} />
                        {row.payment ? <RowPayment row={row} /> : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <RowRequested row={row} today={today} />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-2">
                        <DecisionButtons row={row} size="sm" {...actions} />
                        <RowMenu row={row} {...actions} />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">No waiting requests match these filters.</p>
      )}
    </section>
  )
}

function StatusChips({
  rows,
  active,
  onSelect,
}: {
  rows: EnrollmentRow[]
  active: StatusChip
  onSelect: (status: StatusChip) => void
}) {
  return (
    <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
      {statusChips.map(({ value, label, dotClassName }) => {
        const count =
          value === "all" ? rows.length : rows.filter((row) => row.status === value).length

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
            {dotClassName ? (
              <span
                aria-hidden="true"
                className={cn("size-2 rounded-full", count ? dotClassName : "bg-border")}
              />
            ) : null}
            {label}
            <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
          </Button>
        )
      })}
    </div>
  )
}

/**
 * Class or cheer enrollments: a queue of requests that need a decision, then
 * everything already reviewed. Search and the program filter narrow both;
 * the status chips narrow only the reviewed list, since the queue is all
 * pending.
 */
export function EnrollmentList({
  kind,
  rows,
  today,
  query,
  onQueryChange,
  addAction,
  ...actions
}: RowActions & {
  kind: "class" | "cheer"
  rows: EnrollmentRow[]
  /** Today's date key, from the server. */
  today: string
  query: string
  onQueryChange: (query: string) => void
  addAction: React.ReactNode
}) {
  const text = copy[kind]
  const [selectedProgramId, setProgramId] = React.useState("all")
  const [status, setStatus] = React.useState<StatusChip>("all")
  const [page, setPage] = React.useState(0)

  const programOptions = React.useMemo(() => {
    const names = new Map<string, string>()
    for (const row of rows) {
      if (row.programId) names.set(row.programId, row.programName)
    }
    return [...names]
      .map(([value, label]) => ({ value, label }))
      .sort((first, second) => first.label.localeCompare(second.label))
  }, [rows])
  // Moving the last athlete out of a class would otherwise leave the list empty.
  const programId = programOptions.some((option) => option.value === selectedProgramId)
    ? selectedProgramId
    : "all"

  const matching = React.useMemo(
    () =>
      rows.filter(
        (row) =>
          (programId === "all" || row.programId === programId) && matchesRowSearch(row, query)
      ),
    [programId, query, rows]
  )
  const waiting = React.useMemo(
    () => sortByOldestRequest(matching.filter((row) => row.status === "pending")),
    [matching]
  )
  const reviewed = matching.filter((row) => row.status !== "pending")
  const filtered = status === "all" ? reviewed : reviewed.filter((row) => row.status === status)

  const waitingTotal = rows.filter((row) => row.status === "pending").length
  const reviewedTotal = rows.length - waitingTotal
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

  return (
    <Card className="w-full bg-white dark:bg-black">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>{text.title}</CardTitle>
          {addAction}
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label={`Search ${text.title.toLowerCase()}`}
              value={query}
              onChange={(event) => {
                onQueryChange(event.target.value)
                setPage(0)
              }}
              placeholder={text.search}
              className="pl-8 sm:w-72"
            />
          </div>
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

        <ReviewQueue
          rows={waiting}
          total={waitingTotal}
          today={today}
          programLabel={text.program}
          {...actions}
        />

        <section aria-labelledby="reviewed-enrollments" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 id="reviewed-enrollments" className="font-semibold">
              Reviewed
            </h3>
            <p aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
              {filtered.length === reviewedTotal
                ? filtered.length.toLocaleString()
                : `${filtered.length.toLocaleString()} of ${reviewedTotal.toLocaleString()}`}
              {reviewedTotal === 1 ? " enrollment" : " enrollments"}
            </p>
          </div>
          <StatusChips
            rows={reviewed}
            active={status}
            onSelect={(value) => {
              setStatus(value)
              setPage(0)
            }}
          />
          {visible.length ? (
            <>
              <ul className={cardGridClassName}>
                {visible.map((row) => (
                  <EnrollmentCard
                    key={row.enrollmentId}
                    row={row}
                    badges={
                      <>
                        <RowStatusBadge row={row} />
                        {row.payment ? <RowPayment row={row} /> : null}
                        {row.contract === "unsigned" ? <RowContract row={row} /> : null}
                        <RowFlags row={row} />
                      </>
                    }
                    requested={<RowRequested row={row} />}
                    {...actions}
                  />
                ))}
              </ul>
              <div className="hidden rounded-md border xl:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Athlete</TableHead>
                      <TableHead>Parent</TableHead>
                      <TableHead>{text.program}</TableHead>
                      <TableHead>Status</TableHead>
                      {kind === "cheer" ? <TableHead>Contract</TableHead> : null}
                      <TableHead>Payment</TableHead>
                      <TableHead>Requested</TableHead>
                      <TableHead>
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((row) => (
                      <TableRow key={row.enrollmentId}>
                        <TableCell>
                          <RowAthlete row={row} />
                        </TableCell>
                        <TableCell>
                          <RowParent row={row} />
                        </TableCell>
                        <TableCell className="min-w-48 whitespace-normal">
                          <RowProgram row={row} />
                          <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
                            <RowFlags row={row} />
                          </div>
                        </TableCell>
                        <TableCell>
                          <RowStatusBadge row={row} />
                        </TableCell>
                        {kind === "cheer" ? (
                          <TableCell>
                            <RowContract row={row} />
                          </TableCell>
                        ) : null}
                        <TableCell>
                          <RowPayment row={row} showDate />
                        </TableCell>
                        <TableCell>
                          <RowRequested row={row} />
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
              {reviewedTotal
                ? "No reviewed enrollments match these filters."
                : rows.length
                  ? "Enrollments appear here once they have been reviewed."
                  : text.empty}
            </p>
          )}
          {pageCount > 1 ? (
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground tabular-nums">
                Page {currentPage + 1} of {pageCount}
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
                  Previous
                </Button>
                <Button type="button" variant="outline" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      </CardContent>
    </Card>
  )
}
