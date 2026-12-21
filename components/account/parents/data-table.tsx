"use client"

import {
  ColumnDef,
  flexRender,
  ColumnFiltersState,
  getFilteredRowModel,
  getCoreRowModel,
  SortingState,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table"
import * as React from "react"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import AddParentCard from "@/components/account/parents/add_parent"
import { Card } from "@/components/ui/card"
import { MobileDataTable } from "@/components/account/parents/mobile-data-table"
import { TableSkeletonRows, type SkeletonColumn } from "@/components/account/skeletons"
import { matchesSearchQuery } from "@/lib/search-text"

interface DataTableProps<TData, TValue> {
  title: string
  columns: ColumnDef<TData, TValue>[]
  data: TData[]
  getRowId?: (row: TData) => string
  getSearchText?: (row: TData) => string
  searchPlaceholder?: string
  initialSearch?: string
  onSearchChange?: (value: string) => void
  renderExpandedRow?: (row: TData) => React.ReactNode
  renderMobileBadge?: (row: TData) => React.ReactNode
  /** Filters rendered beside the search box. */
  toolbar?: React.ReactNode
  /** Content rendered between the title and the search row. */
  summary?: React.ReactNode
  /** Size of the unfiltered list when `data` is already narrowed by `toolbar`. */
  totalCount?: number
  countNoun?: string
  emptyState?: React.ReactNode
  /** The server already searched and filtered `data`; show `matchedCount`. */
  manualFiltering?: boolean
  matchedCount?: number
  /** Rendered under the table, e.g. paging controls. */
  footer?: React.ReactNode
  /** New rows are on the way: show placeholder rows instead of stale ones. */
  loading?: boolean
}

export { matchesSearchQuery } from "@/lib/search-text"

export function DataTable<TData, TValue>({
  title,
  columns,
  data,
  getRowId,
  getSearchText,
  searchPlaceholder,
  initialSearch,
  onSearchChange,
  renderExpandedRow,
  renderMobileBadge,
  toolbar,
  summary,
  totalCount,
  countNoun = "results",
  emptyState,
  manualFiltering = false,
  matchedCount,
  footer,
  loading = false,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = React.useState<SortingState>([])
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(
    []
  )
  const [globalFilter, setGlobalFilter] = React.useState(
    getSearchText ? initialSearch ?? "" : ""
  )
  const [expandedRowId, setExpandedRowId] = React.useState<string | null>(null)
  const table = useReactTable({
    data,
    columns,
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    getFilteredRowModel: getFilteredRowModel(),
    globalFilterFn: (row, _columnId, filterValue) =>
      manualFiltering ||
      (Boolean(getSearchText) &&
        matchesSearchQuery(getSearchText!(row.original), String(filterValue ?? ""))),
    state: {
      sorting,
      columnFilters,
      globalFilter,
    },
    getCoreRowModel: getCoreRowModel(),
  })

  const visibleRows = table.getRowModel().rows
  // Keep the table about the same height while it reloads.
  const skeletonRowCount = Math.min(Math.max(visibleRows.length, 3), 8)
  const skeletonColumns: SkeletonColumn[] = table
    .getVisibleLeafColumns()
    .map((column) => (column.id === "actions" ? { shape: "icon" } : ""))

  const isUnifiedSearch = Boolean(getSearchText)
  const lastNameColumn = table.getColumn("last_name")
  const searchValue = isUnifiedSearch
    ? globalFilter
    : ((lastNameColumn?.getFilterValue() as string) ?? "")

  function shouldIgnoreRowClick(event: React.MouseEvent<HTMLTableRowElement>) {
    const target = event.target

    return (
      target instanceof HTMLElement &&
      Boolean(target.closest("button,a,input,select,textarea,[role='menuitem']"))
    )
  }

  return (
    <div className="w-full flex flex-col items-start">
      <Card className="w-full bg-white dark:bg-black">
        <div className="flex items-start justify-between gap-3 px-4">
          <h1 className="text-2xl font-bold">
            {title}
          </h1>
          <AddParentCard />
        </div>
        {summary ? <div className="px-4">{summary}</div> : null}
        <div className="mb-3 flex flex-col gap-3 px-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Input
              type="search"
              aria-label={
                isUnifiedSearch
                  ? `Search ${title}`
                  : "Filter by last name"
              }
              placeholder={
                searchPlaceholder ??
                (isUnifiedSearch
                  ? "Search..."
                  : "Filter by last name...")
              }
              value={searchValue}
              onChange={(event) => {
                if (isUnifiedSearch) {
                  setGlobalFilter(event.target.value)
                  onSearchChange?.(event.target.value)
                  return
                }

                lastNameColumn?.setFilterValue(event.target.value)
              }}
              className="sm:w-64"
            />
            {toolbar}
          </div>
          <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
            {(manualFiltering && matchedCount !== undefined
              ? matchedCount
              : table.getFilteredRowModel().rows.length
            ).toLocaleString()} of{" "}
            {(totalCount ?? table.getCoreRowModel().rows.length).toLocaleString()} {countNoun}
          </p>
        </div>
        <div className="md:hidden">
          <MobileDataTable
            rows={visibleRows}
            loading={loading}
            skeletonRowCount={Math.min(skeletonRowCount, 4)}
            getRowId={getRowId}
            expandedRowId={expandedRowId}
            onExpandedRowIdChange={setExpandedRowId}
            renderExpandedRow={renderExpandedRow}
            renderBadge={renderMobileBadge}
            emptyState={emptyState}
          />
        </div>
        <div className="mx-4 hidden max-h-[min(40rem,70svh)] overflow-y-auto rounded-md border md:block">
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-background">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    return (
                      <TableHead key={header.id}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                      </TableHead>
                    )
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableSkeletonRows columns={skeletonColumns} rows={skeletonRowCount} />
              ) : visibleRows.length ? (
                visibleRows.map((row) => {
                  const rowId = getRowId?.(row.original) ?? row.id
                  const isExpanded = expandedRowId === rowId
                  const expandedContent = isExpanded ? renderExpandedRow?.(row.original) : null

                  return (
                    <React.Fragment key={row.id}>
                      <TableRow
                        aria-expanded={
                          renderExpandedRow ? isExpanded : undefined
                        }
                        className={
                          renderExpandedRow ? "cursor-pointer" : undefined
                        }
                        data-state={row.getIsSelected() && "selected"}
                        onClick={(event) => {
                          if (!renderExpandedRow || shouldIgnoreRowClick(event)) {
                            return
                          }

                          setExpandedRowId((current) =>
                            current === rowId ? null : rowId
                          )
                        }}
                      >
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                      {isExpanded && expandedContent ? (
                        <TableRow>
                          <TableCell
                            colSpan={row.getVisibleCells().length}
                            className="whitespace-normal bg-muted/30 p-4"
                          >
                            <div className="animate-in fade-in-0 slide-in-from-top-1 duration-200 ease-out motion-reduce:slide-in-from-top-0">
                              {expandedContent}
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </React.Fragment>
                  )
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-24 text-center">
                    {emptyState ?? "No results."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        {footer ? <div className="px-4">{footer}</div> : null}
    </Card>
    </div>
  )
}
