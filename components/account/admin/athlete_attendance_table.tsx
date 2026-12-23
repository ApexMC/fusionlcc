"use client"

import { Fragment, type MouseEvent } from "react"
import { ChevronRight, History } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  absenceLimits,
  categoryLabels,
  standingLabels,
  type AbsenceTotals,
  type AthleteAttendanceSummary,
  type AttendanceCategory,
  type AttendanceStanding,
} from "@/lib/account/attendance"
import { cn } from "@/lib/utils"

const limitedCategories = ["cheer", "gymnastics"] as const
const columnCount = 8

const standingBadgeVariant = {
  "over-limit": "destructive",
  "at-limit": "warning",
  approaching: "warning",
  within: "success",
  "no-records": "outline",
  "not-applicable": "outline",
} as const satisfies Record<AttendanceStanding, string>

export function AttendanceStandingBadge({ standing }: { standing: AttendanceStanding }) {
  return <Badge variant={standingBadgeVariant[standing]}>{standingLabels[standing]}</Badge>
}

/** Only standings that need a look get a badge, so they stand out in the list. */
function RowStanding({ standing }: { standing: AttendanceStanding }) {
  return standing === "within" || standing === "not-applicable" ? (
    <span className="text-xs text-muted-foreground">{standingLabels[standing]}</span>
  ) : (
    <AttendanceStandingBadge standing={standing} />
  )
}

function hasCategory(athlete: AthleteAttendanceSummary, category: AttendanceCategory) {
  return athlete.programs.some((program) => program.category === category)
}

/** Colored on the same thresholds as the athlete's standing. */
function AbsenceCount({ count, limit }: { count: number; limit: number | null }) {
  return (
    <span
      className={cn(
        "tabular-nums",
        !count && "text-muted-foreground",
        limit !== null && count >= limit - 1 && "font-semibold text-amber-700 dark:text-amber-300",
        limit !== null && count > limit && "text-destructive dark:text-destructive"
      )}
    >
      {count}
      {limit === null ? null : `/${limit}`}
    </span>
  )
}

function CategoryAbsences({
  athlete,
  category,
  kind,
}: {
  athlete: AthleteAttendanceSummary
  category: (typeof limitedCategories)[number]
  kind: "excused" | "unexcused"
}) {
  return (
    <AbsenceCount
      count={athlete.totals[category][kind]}
      limit={athlete.policyApplies ? absenceLimits[kind] : null}
    />
  )
}

const breakdownColumns: { key: keyof AbsenceTotals; label: string }[] = [
  { key: "present", label: "Present" },
  { key: "excused", label: "Excused" },
  { key: "unexcused", label: "Unexcused" },
  { key: "late", label: "Late" },
  { key: "incomplete", label: "Missing" },
]
const breakdownGrid = "sm:grid sm:grid-cols-[minmax(0,1fr)_repeat(5,4.5rem)] sm:gap-x-2"

function AttendanceBreakdown({
  athlete,
  onViewHistory,
}: {
  athlete: AthleteAttendanceSummary
  onViewHistory: () => void
}) {
  const categories = (["cheer", "gymnastics", "other"] as const).filter((category) =>
    hasCategory(athlete, category)
  )

  return (
    <div className="max-w-3xl space-y-3 text-sm">
      <p className="text-xs text-muted-foreground lg:hidden">{athlete.parentName}</p>
      {categories.length ? (
        <div className="space-y-3 sm:space-y-2">
          <div
            aria-hidden="true"
            className={cn("hidden text-xs text-muted-foreground", breakdownGrid)}
          >
            <span />
            {breakdownColumns.map((column) => (
              <span key={column.key} className="text-right">
                {column.label}
              </span>
            ))}
          </div>
          {categories.map((category) => (
            <div key={category} className={breakdownGrid}>
              <div className="min-w-0 break-words whitespace-normal">
                <span className="font-medium">{categoryLabels[category]}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {athlete.programs
                    .filter((program) => program.category === category)
                    .map((program) => program.name)
                    .join(", ")}
                  {athlete.policyApplies && category === "other" ? " (no limit)" : ""}
                </span>
              </div>
              <dl className="mt-1 flex justify-between gap-2 sm:contents">
                {breakdownColumns.map((column) => (
                  <div key={column.key} className="sm:text-right">
                    <dt className="text-[11px] text-muted-foreground sm:sr-only">{column.label}</dt>
                    <dd className="tabular-nums">{athlete.totals[category][column.key]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground">No teams or class sessions this season.</p>
      )}
      <Button type="button" variant="outline" size="sm" onClick={onViewHistory}>
        <History />
        View full history
      </Button>
    </div>
  )
}

/** Shared with the loading state so the columns do not move when data arrives. */
export function AthleteTableHeader() {
  return (
    <TableHeader>
      <TableRow className="border-b-0 hover:bg-transparent">
        <TableHead rowSpan={2} className="pb-1.5 align-bottom">Athlete</TableHead>
        <TableHead rowSpan={2} className="pb-1.5 align-bottom">Parent</TableHead>
        <TableHead rowSpan={2} className="pb-1.5 align-bottom">Standing</TableHead>
        {limitedCategories.map((category) => (
          <TableHead
            key={category}
            colSpan={2}
            scope="colgroup"
            className="h-8 text-right"
          >
            {categoryLabels[category]}
          </TableHead>
        ))}
        <TableHead rowSpan={2} className="text-right pb-1.5 align-bottom">Missing marks</TableHead>
      </TableRow>
      <TableRow className="hover:bg-transparent">
        {limitedCategories.map((category) => (
          <Fragment key={category}>
            <TableHead scope="col" className="h-7 pb-1.5 text-right align-bottom text-xs font-normal text-muted-foreground">
              Excused
            </TableHead>
            <TableHead scope="col" className="h-7 pb-1.5 text-right align-bottom text-xs font-normal text-muted-foreground">
              Unexcused
            </TableHead>
          </Fragment>
        ))}
      </TableRow>
    </TableHeader>
  )
}

type AthleteRowsProps = {
  athletes: AthleteAttendanceSummary[]
  expandedId: string | null
  onToggle: (athleteId: string) => void
  onViewHistory: (athleteId: string) => void
}

function WideRows({ athletes, expandedId, onToggle, onViewHistory }: AthleteRowsProps) {
  function toggleFromRow(event: MouseEvent<HTMLTableRowElement>, athleteId: string) {
    // The name button already toggles; do not undo it when its click bubbles.
    if (event.target instanceof Element && event.target.closest("button,a")) return
    onToggle(athleteId)
  }

  return (
    <div className="hidden overflow-hidden rounded-md border lg:block">
      <Table aria-label="Season attendance by athlete">
        <AthleteTableHeader />
        <TableBody>
          {athletes.map((athlete) => {
            const expanded = expandedId === athlete.id
            const detailsId = `athlete-details-${athlete.id}`

            return (
              <Fragment key={athlete.id}>
                <TableRow
                  className="cursor-pointer"
                  onClick={(event) => toggleFromRow(event, athlete.id)}
                >
                  <TableCell className="whitespace-normal">
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto min-w-0 shrink justify-start gap-1.5 p-0 text-left whitespace-normal"
                      aria-expanded={expanded}
                      aria-controls={expanded ? detailsId : undefined}
                      onClick={() => onToggle(athlete.id)}
                    >
                      <ChevronRight
                        className={cn(
                          "text-muted-foreground transition-transform motion-reduce:transition-none",
                          expanded && "rotate-90"
                        )}
                      />
                      {athlete.name}
                    </Button>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {athlete.parentName}
                  </TableCell>
                  <TableCell>
                    <RowStanding standing={athlete.standing} />
                  </TableCell>
                  {limitedCategories.map((category) =>
                    (["excused", "unexcused"] as const).map((kind) => (
                      <TableCell key={`${category}-${kind}`} className="text-right">
                        {hasCategory(athlete, category) ? (
                          <CategoryAbsences athlete={athlete} category={category} kind={kind} />
                        ) : (
                          <span className="text-muted-foreground">–</span>
                        )}
                      </TableCell>
                    ))
                  )}
                  <TableCell className="text-right">
                    {athlete.incomplete ? (
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        {athlete.incomplete}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">–</span>
                    )}
                  </TableCell>
                </TableRow>
                {expanded ? (
                  <TableRow id={detailsId} className="hover:bg-transparent">
                    <TableCell colSpan={columnCount} className="bg-muted/30 py-3 pr-4 pl-7.5 whitespace-normal">
                      <AttendanceBreakdown
                        athlete={athlete}
                        onViewHistory={() => onViewHistory(athlete.id)}
                      />
                    </TableCell>
                  </TableRow>
                ) : null}
              </Fragment>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

function StackedRows({ athletes, expandedId, onToggle, onViewHistory }: AthleteRowsProps) {
  return (
    <div className="space-y-2 lg:hidden">
      <p className="text-xs text-muted-foreground">Absences are shown as excused · unexcused.</p>
      <ul className="divide-y rounded-md border" aria-label="Season attendance by athlete">
        {athletes.map((athlete) => {
          const expanded = expandedId === athlete.id
          const detailsId = `athlete-details-stacked-${athlete.id}`
          const categories = limitedCategories.filter((category) => hasCategory(athlete, category))

          return (
            <li key={athlete.id}>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={expanded ? detailsId : undefined}
                onClick={() => onToggle(athlete.id)}
                className="flex w-full items-start gap-2 p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-expanded:bg-muted/50"
              >
                <ChevronRight
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                    expanded && "rotate-90"
                  )}
                />
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{athlete.name}</span>
                    <span className="shrink-0">
                      <RowStanding standing={athlete.standing} />
                    </span>
                  </span>
                  {categories.length || athlete.incomplete ? (
                    <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                      {categories.map((category) => (
                        <span key={category}>
                          <span className="text-muted-foreground">{categoryLabels[category]} </span>
                          <CategoryAbsences athlete={athlete} category={category} kind="excused" />
                          <span className="text-muted-foreground"> · </span>
                          <CategoryAbsences athlete={athlete} category={category} kind="unexcused" />
                        </span>
                      ))}
                      {athlete.incomplete ? (
                        <span className="font-medium text-amber-700 dark:text-amber-300">
                          {athlete.incomplete} missing
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </span>
              </button>
              {expanded ? (
                <div id={detailsId} className="border-t bg-muted/30 p-3">
                  <AttendanceBreakdown
                    athlete={athlete}
                    onViewHistory={() => onViewHistory(athlete.id)}
                  />
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** One line per athlete; opening a row shows that athlete's full counts. */
export function AthleteAttendanceTable(props: AthleteRowsProps) {
  return (
    <>
      <StackedRows {...props} />
      <WideRows {...props} />
    </>
  )
}
