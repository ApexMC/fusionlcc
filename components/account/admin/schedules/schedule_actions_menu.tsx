"use client"

import * as React from "react"
import { LoaderCircle, MoreVertical, Pencil, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

import type { ScheduleRow } from "./schedule_rows"

/** Everything staff can do to one schedule, behind a kebab button. */
export function ScheduleActionsMenu({
  row,
  saving,
  disabled,
  onEdit,
  onActiveChange,
  onDelete,
}: {
  row: ScheduleRow
  saving: boolean
  disabled: boolean
  onEdit: () => void
  onActiveChange: (isActive: boolean) => void
  onDelete: () => void
}) {
  // Runs once the menu has closed and focus is back on the kebab, so a dialog
  // opened from here returns focus to it instead of losing the person's place.
  const chosenAction = React.useRef<(() => void) | null>(null)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={`${saving ? "Saving" : "Actions for"} ${row.programName}, ${row.scheduleLabel}`}
        >
          {saving ? <LoaderCircle className="animate-spin" /> : <MoreVertical />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-48"
        onCloseAutoFocus={() => {
          chosenAction.current?.()
          chosenAction.current = null
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            chosenAction.current = onEdit
          }}
        >
          <Pencil />
          Edit…
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Set status</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={row.isActive ? "active" : "inactive"}
          onValueChange={(status) => {
            const isActive = status === "active"
            if (isActive !== row.isActive) chosenAction.current = () => onActiveChange(isActive)
          }}
        >
          <DropdownMenuRadioItem value="active">Active</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="inactive">Inactive</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            chosenAction.current = onDelete
          }}
        >
          <Trash2 />
          Delete…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
