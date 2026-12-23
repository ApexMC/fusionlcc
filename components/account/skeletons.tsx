import type { ReactNode } from "react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"

/*
 * Loading placeholders shaped like the account tables and cards they stand in
 * for, so content swaps in without the layout jumping. Safe to render from
 * server `loading.tsx` files and from client components.
 */

/** What a placeholder cell looks like. Plain strings are text columns. */
export type SkeletonColumn =
  | string
  | {
      label?: string
      align?: "left" | "center" | "right"
      /** text: a line of copy; badge: a status pill; control: a select or button; icon: an icon button. */
      shape?: "text" | "badge" | "control" | "icon"
    }

// Repeatable widths so rows read like real text instead of one solid bar,
// and render identically on the server and the client. Fractions of the
// cell, so columns size to their headings and the table never overflows.
const textWidths = ["w-3/4", "w-full", "w-1/2", "w-5/6", "w-2/3", "w-full", "w-3/5", "w-4/5"]

function textWidth(row: number, column: number) {
  return textWidths[(row * 3 + column) % textWidths.length]
}

function normalizeColumn(column: SkeletonColumn) {
  return typeof column === "string"
    ? { label: column, align: "left" as const, shape: "text" as const }
    : { label: column.label ?? "", align: column.align ?? "left", shape: column.shape ?? "text" }
}

const alignClassName = {
  left: "justify-start",
  center: "justify-center",
  right: "justify-end",
}

/**
 * Marks a region busy and announces one short label to screen readers while
 * the placeholders inside stay silent.
 */
export function LoadingRegion({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div aria-busy="true" className={className}>
      <span role="status" className="sr-only">
        {label}
      </span>
      {children}
    </div>
  )
}

function SkeletonCell({
  column,
  row,
  index,
}: {
  column: ReturnType<typeof normalizeColumn>
  row: number
  index: number
}) {
  return (
    <div className={cn("flex h-8 items-center", alignClassName[column.align])}>
      {column.shape === "badge" ? (
        <Skeleton className="h-5 w-20 rounded-full" />
      ) : column.shape === "control" ? (
        <Skeleton className="h-8 w-28 rounded-lg" />
      ) : column.shape === "icon" ? (
        <Skeleton className="size-8 rounded-lg" />
      ) : (
        <Skeleton className={cn("h-4 min-w-8", textWidth(row, index))} />
      )}
    </div>
  )
}

/** Placeholder rows for an existing `<TableBody>`, e.g. while a page refetches. */
export function TableSkeletonRows({
  columns,
  rows = 6,
}: {
  columns: readonly SkeletonColumn[]
  rows?: number
}) {
  const normalized = columns.map(normalizeColumn)

  return Array.from({ length: rows }, (_, row) => (
    <TableRow key={row} className="hover:bg-transparent">
      {normalized.map((column, index) => (
        <TableCell key={index}>
          <SkeletonCell column={column} row={row} index={index} />
        </TableCell>
      ))}
    </TableRow>
  ))
}

/** One card in the layout the account tables switch to on narrow screens. */
export function MobileRowSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-lg border p-3", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
        <Skeleton className="size-8 shrink-0 rounded-lg" />
      </div>
      <Skeleton className="mt-3 h-10 w-full rounded-lg" />
    </div>
  )
}

export function MobileRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
      {Array.from({ length: rows }, (_, index) => (
        <MobileRowSkeleton key={index} />
      ))}
    </div>
  )
}

/** The width where a table replaces its cards. Match the real table. */
type TableFrom = "md" | "lg" | "xl"

const cardsUntilClassName: Record<TableFrom, string> = {
  md: "md:hidden",
  lg: "lg:hidden",
  xl: "xl:hidden",
}

const tableFromClassName: Record<TableFrom, string> = {
  md: "md:block",
  lg: "lg:block",
  xl: "xl:block",
}

/**
 * A table with its real column headings and placeholder rows where it fits,
 * and placeholder cards on narrower screens.
 */
export function TableSkeleton({
  columns,
  rows = 6,
  mobileRows = 3,
  tableFrom = "md",
  className,
}: {
  columns: readonly SkeletonColumn[]
  rows?: number
  mobileRows?: number
  tableFrom?: TableFrom
  className?: string
}) {
  const normalized = columns.map(normalizeColumn)

  return (
    <>
      <div className={cardsUntilClassName[tableFrom]}>
        <MobileRowsSkeleton rows={mobileRows} />
      </div>
      <div className={cn("hidden overflow-hidden rounded-md border", tableFromClassName[tableFrom], className)}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {normalized.map((column, index) => (
                <TableHead
                  key={index}
                  className={cn(
                    column.align === "right" && "text-right",
                    column.align === "center" && "text-center"
                  )}
                >
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableSkeletonRows columns={columns} rows={rows} />
          </TableBody>
        </Table>
      </div>
    </>
  )
}

/** A search box and `filters` select placeholders, as in the table toolbars. */
export function ToolbarSkeleton({
  filters = 1,
  className,
}: {
  filters?: number
  className?: string
}) {
  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center", className)}>
      <Skeleton className="h-8 w-full rounded-lg sm:w-64" />
      {Array.from({ length: filters }, (_, index) => (
        <Skeleton key={index} className="h-8 w-full rounded-lg sm:w-36" />
      ))}
    </div>
  )
}

/**
 * The card + toolbar + table layout most admin managers use. The title is
 * real text, since it never depends on the data being loaded.
 */
export function TableCardSkeleton({
  title,
  columns,
  rows,
  toolbar = true,
  filters = 1,
  action = false,
  tableFrom,
  className,
}: {
  title: string
  columns: readonly SkeletonColumn[]
  rows?: number
  tableFrom?: TableFrom
  /** Show the search box row above the table. */
  toolbar?: boolean
  /** Select placeholders beside the search box. */
  filters?: number
  /** Show a button placeholder beside the title, e.g. "Add" or "Create". */
  action?: boolean
  className?: string
}) {
  return (
    <Card className={cn("w-full bg-white dark:bg-black", className)}>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>{title}</CardTitle>
          {action ? <Skeleton className="h-8 w-32 rounded-lg" /> : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {toolbar ? <ToolbarSkeleton filters={filters} /> : null}
        <TableSkeleton columns={columns} rows={rows} mobileRows={rows} tableFrom={tableFrom} />
      </CardContent>
    </Card>
  )
}

/** Matches `DashboardStatCard`: label, large value, one-line detail. */
export function StatCardSkeleton({ label }: { label?: string }) {
  return (
    <div className="h-full rounded-lg border border-border bg-card p-4">
      {label ? (
        <div className="text-sm text-muted-foreground">{label}</div>
      ) : (
        <Skeleton className="my-1 h-3 w-24" />
      )}
      <Skeleton className="mt-3 mb-1 h-6 w-20" />
      <Skeleton className="mt-2 mb-1 h-3 w-32" />
    </div>
  )
}

/** Matches `DashboardStatGrid`. */
export function StatGridSkeleton({ count = 4, labels }: { count?: number; labels?: string[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {Array.from({ length: labels?.length ?? count }, (_, index) => (
        <StatCardSkeleton key={index} label={labels?.[index]} />
      ))}
    </div>
  )
}

/** A titled card with a few lines of placeholder copy. */
export function SectionCardSkeleton({
  title,
  lines = 3,
  className,
  children,
}: {
  title?: string
  lines?: number
  className?: string
  children?: ReactNode
}) {
  return (
    <Card className={cn("w-full bg-white dark:bg-black", className)}>
      <CardHeader>
        {title ? <CardTitle>{title}</CardTitle> : <Skeleton className="h-5 w-40" />}
      </CardHeader>
      <CardContent className="space-y-3">
        {children ??
          Array.from({ length: lines }, (_, index) => (
            <Skeleton
              key={index}
              className={cn("h-4", index === lines - 1 ? "w-2/3" : "w-full")}
            />
          ))}
      </CardContent>
    </Card>
  )
}

/** Rows of a divided list: a line of text, a meta line, and a trailing pill. */
export function ListRowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ol className="divide-y">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="flex items-start justify-between gap-3 py-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cn("h-4", index % 2 ? "w-3/5" : "w-4/5")} />
            <Skeleton className="h-3 w-40" />
          </div>
          <Skeleton className="h-5 w-24 shrink-0 rounded-full" />
        </li>
      ))}
    </ol>
  )
}

/**
 * Labeled filter fields in a grid, as in the session and attendance filters.
 * Labels are real; only the controls are placeholders. With
 * `collapseOnMobile`, phones see the "Filters & Sort" toggle instead.
 */
export function FilterFieldsSkeleton({
  labels,
  collapseOnMobile = false,
  className,
}: {
  labels: readonly string[]
  collapseOnMobile?: boolean
  className?: string
}) {
  return (
    <>
      {collapseOnMobile ? <Skeleton className="h-10 w-full rounded-lg md:hidden" /> : null}
      <div
        className={cn(
          "grid gap-3 md:grid-cols-2 xl:grid-cols-4",
          collapseOnMobile && "hidden md:grid",
          className
        )}
      >
        {labels.map((label) => (
          <div key={label} className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            {label}
            <Skeleton className="h-8 w-full rounded-lg" />
          </div>
        ))}
      </div>
    </>
  )
}
