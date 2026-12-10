"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { ArrowUpDown } from "lucide-react"
import { type SortKey, type SortDirection } from "./helpers"

export function SortHeaderButton({
  sortKey,
  activeSortKey,
  sortDirection,
  align = "left",
  onSort,
  children,
}: {
  sortKey: SortKey
  activeSortKey: SortKey
  sortDirection: SortDirection
  align?: "left" | "right"
  onSort: (sortKey: SortKey) => void
  children: React.ReactNode
}) {
  const isActive = activeSortKey === sortKey

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={`h-auto px-0 text-xs font-semibold text-muted-foreground hover:bg-transparent ${
        align === "right" ? "ml-auto" : ""
      }`}
      onClick={() => onSort(sortKey)}
    >
      {children}
      <ArrowUpDown
        className={isActive ? "text-foreground" : "text-muted-foreground"}
      />
      {isActive ? (
        <span className="sr-only">sorted {sortDirection}</span>
      ) : null}
    </Button>
  )
}
