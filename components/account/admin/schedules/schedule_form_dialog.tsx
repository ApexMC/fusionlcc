"use client"

import * as React from "react"
import { CalendarPlus, Save } from "lucide-react"

import { useReturnFocus } from "@/components/account/admin/enrollments/use_return_focus"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { SmartSelect } from "@/components/ui/smart-select"
import { weekdayOptions } from "@/lib/scheduling"

import {
  toScheduleDraft,
  type ScheduleDraft,
  type ScheduleKind,
  type ScheduleRow,
} from "./schedule_rows"

export type ScheduleProgramOption = { value: string; label: string }

const copy = {
  class: { title: "class schedule", program: "Class", search: "Search classes..." },
  cheer: { title: "cheer schedule", program: "Team", search: "Search teams..." },
} as const

const selectClassName = "h-8 w-full rounded-lg border border-input bg-background px-2 text-sm"

type ScheduleFormProps = {
  kind: ScheduleKind
  /** The schedule to edit, or null to add one. */
  row: ScheduleRow | null
  programs: ScheduleProgramOption[]
  /** The season a new class time goes in. */
  seasonName: string | null
  /** Resolves to what went wrong, or null once saved. */
  onSave: (draft: ScheduleDraft) => Promise<string | null>
  onSaved: () => void
}

function ScheduleForm({ kind, row, programs, seasonName, onSave, onSaved }: ScheduleFormProps) {
  const text = copy[kind]
  const [draft, setDraft] = React.useState<ScheduleDraft>(() =>
    row
      ? toScheduleDraft(row)
      : {
          programId: programs[0]?.value ?? "",
          dayOfWeek: "monday",
          startTime: "",
          endTime: "",
          isActive: true,
          capacity: "",
        }
  )
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const programOptions = programs.some((program) => program.value === draft.programId)
    ? programs
    : [{ value: draft.programId, label: row?.programName ?? `Choose a ${text.program.toLowerCase()}` }, ...programs]

  function change(values: Partial<ScheduleDraft>) {
    setDraft((current) => ({ ...current, ...values }))
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    const problem = await onSave(draft)
    setSaving(false)

    if (problem) setError(problem)
    else onSaved()
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{row ? `Edit ${text.title}` : `Add ${text.title}`}</DialogTitle>
        <DialogDescription>
          {row
            ? `${row.programName} · ${row.scheduleLabel}`
            : kind === "class"
              ? `Create a class time for ${seasonName ?? "this season"}.`
              : "Create a cheer practice time for a team."}
        </DialogDescription>
      </DialogHeader>
      <div className="my-6 grid gap-4">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{text.program}</span>
          <SmartSelect
            value={draft.programId}
            onValueChange={(programId) => change({ programId })}
            options={programOptions}
            searchPlaceholder={text.search}
            className={selectClassName}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Day</span>
          <SmartSelect
            value={draft.dayOfWeek}
            onValueChange={(dayOfWeek) => change({ dayOfWeek })}
            options={weekdayOptions}
            className={selectClassName}
          />
        </label>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Start</span>
            <Input
              type="time"
              required
              value={draft.startTime}
              onChange={(event) => change({ startTime: event.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">End</span>
            <Input
              type="time"
              required
              value={draft.endTime}
              onChange={(event) => change({ endTime: event.target.value })}
            />
          </label>
        </div>
        {kind === "class" ? (
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Capacity</span>
            <Input
              type="number"
              min={1}
              max={500}
              inputMode="numeric"
              placeholder="No limit"
              value={draft.capacity}
              onChange={(event) => change({ capacity: event.target.value })}
            />
            <span className="text-xs text-muted-foreground">
              Requests past this number go on a waitlist.
            </span>
          </label>
        ) : null}
        <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
          <input
            type="checkbox"
            checked={draft.isActive}
            onChange={(event) => change({ isActive: event.target.checked })}
            className="size-4"
          />
          <span className="font-medium">Active</span>
        </label>
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={saving}>
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={saving || !draft.programId}>
          {row ? <Save /> : <CalendarPlus />}
          {row ? (saving ? "Saving" : "Save changes") : saving ? "Adding" : "Add schedule"}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Adds a class or practice time, or edits one. */
export function ScheduleFormDialog({
  open,
  onOpenChange,
  ...form
}: Omit<ScheduleFormProps, "onSaved"> & {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const returnFocus = useReturnFocus()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" {...returnFocus}>
        {/* Mounted with the dialog, so every opening starts from the saved values. */}
        <ScheduleForm {...form} onSaved={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}
