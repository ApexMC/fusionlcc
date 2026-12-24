"use client"

import type { ReactNode } from "react"
import { Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/*
 * Controls the admin lists (enrollments, schedules) share, so searching,
 * filtering, and paging look and work the same on each page.
 */

export function ListSearch({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string
  value: string
  placeholder: string
  onChange: (value: string) => void
}) {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="pl-8 sm:w-72"
      />
    </div>
  )
}

/** One choice in a row of filters, with how many items it holds. */
export function FilterChip({
  active,
  label,
  count,
  marker,
  trailing,
  onClick,
}: {
  active: boolean
  label: string
  count: number
  /** A dot or icon before the label. */
  marker?: ReactNode
  /** Anything after the count, such as a badge. */
  trailing?: ReactNode
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={active}
      className={cn(active && "border-primary bg-muted dark:border-primary dark:bg-muted")}
      onClick={onClick}
    >
      {marker}
      {label}
      <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
      {trailing}
    </Button>
  )
}

/** A status color for a chip, grayed out when the chip holds nothing. */
export function FilterDot({ className, empty }: { className: string; empty: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn("size-2 rounded-full", empty ? "bg-border" : className)}
    />
  )
}

/** Previous and next buttons; nothing when everything fits on one page. */
export function ListPager({
  page,
  pageCount,
  onPageChange,
}: {
  /** Counted from zero. */
  page: number
  pageCount: number
  onPageChange: (page: number) => void
}) {
  if (pageCount <= 1) return null

  return (
    <div className="flex items-center justify-between">
      <p className="text-xs text-muted-foreground tabular-nums">
        Page {page + 1} of {pageCount}
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" disabled={page === 0} onClick={() => onPageChange(page - 1)}>
          Previous
        </Button>
        <Button type="button" variant="outline" disabled={page + 1 >= pageCount} onClick={() => onPageChange(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  )
}
