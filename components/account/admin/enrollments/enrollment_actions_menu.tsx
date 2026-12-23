"use client"

import * as React from "react"
import { ArrowLeftRight, LoaderCircle, MoreVertical } from "lucide-react"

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

import type { EnrollmentRow } from "./enrollment_rows"

const statusChoices = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "active", label: "Active" },
  // These two ask for confirmation first.
  { value: "denied", label: "Denied…", destructive: true },
  { value: "canceled", label: "Canceled…", destructive: true },
]

/** Everything staff can do to one enrollment, behind a kebab button. */
export function EnrollmentActionsMenu({
  row,
  saving,
  disabled,
  onReassign,
  onStatusChange,
}: {
  row: EnrollmentRow
  saving: boolean
  disabled: boolean
  onReassign: () => void
  onStatusChange: (status: string) => void
}) {
  const isKnownStatus = statusChoices.some((choice) => choice.value === row.status)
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
          aria-label={
            saving
              ? `Saving ${row.athleteName}'s ${row.programName} enrollment`
              : `Actions for ${row.athleteName}'s ${row.programName} enrollment`
          }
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
            chosenAction.current = onReassign
          }}
        >
          <ArrowLeftRight />
          Re-assign…
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Set status</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={row.status}
          onValueChange={(status) => {
            chosenAction.current = () => onStatusChange(status)
          }}
        >
          {/* Only Stripe marks an enrollment overdue, so staff can see it but not pick it. */}
          {isKnownStatus ? null : (
            <DropdownMenuRadioItem value={row.status} disabled className="capitalize">
              {row.status === "inactive" ? "Overdue" : row.status}
            </DropdownMenuRadioItem>
          )}
          {statusChoices.map((choice) => (
            <DropdownMenuRadioItem
              key={choice.value}
              value={choice.value}
              variant={choice.destructive ? "destructive" : "default"}
            >
              {choice.value === row.status ? choice.label.replace("…", "") : choice.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
