"use client"

import * as React from "react"
import { CalendarPlus } from "lucide-react"

import { useReturnFocus } from "@/components/account/admin/enrollments/use_return_focus"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useToast } from "@/components/ui/toast"

import { ScheduleFormDialog, type ScheduleProgramOption } from "./schedule_form_dialog"
import { ScheduleList } from "./schedule_list"
import {
  toScheduleDraft,
  type ScheduleDraft,
  type ScheduleKind,
  type ScheduleRow,
} from "./schedule_rows"
import type { ScheduleCoaching } from "./use_schedule_coaches"

type ActionResult = { ok: boolean; message: string }

const newScheduleId = "new"

/**
 * The schedule list with its add, edit, and delete dialogs. The save and
 * remove actions refresh the page's data themselves.
 */
export function ScheduleManager({
  kind,
  save,
  remove,
  programs,
  seasonName = null,
  canAdd,
  ...list
}: {
  kind: ScheduleKind
  /** Adds a schedule when `row` is null. */
  save: (draft: ScheduleDraft, row: ScheduleRow | null) => Promise<ActionResult>
  remove: (row: ScheduleRow) => Promise<ActionResult>
  programs: ScheduleProgramOption[]
  seasonName?: string | null
  canAdd: boolean
  heading: string
  emptyMessage: string
  rows: ScheduleRow[]
  coaching: ScheduleCoaching
  query: string
  onQueryChange: (query: string) => void
  seasonPicker?: React.ReactNode
}) {
  const name = kind === "class" ? "Class schedule" : "Cheer schedule"
  const [busyId, setBusyId] = React.useState<string | null>(null)
  // The row outlives `open`, so its text stays put while a dialog fades out.
  const [editing, setEditing] = React.useState<ScheduleRow | null>(null)
  const [formOpen, setFormOpen] = React.useState(false)
  const [deleting, setDeleting] = React.useState<ScheduleRow | null>(null)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const returnFocus = useReturnFocus()
  const { toast } = useToast()

  /** Resolves to what went wrong, or null when it worked. */
  async function run(
    scheduleId: string,
    done: "saved" | "deleted",
    action: () => Promise<ActionResult>
  ) {
    let problem: string | null = null
    setBusyId(scheduleId)

    try {
      const result = await action()
      if (result.ok) {
        toast({ title: `${name} ${done}`, description: result.message, variant: "success" })
      } else {
        problem = result.message
      }
    } catch (error) {
      problem = error instanceof Error ? error.message : "Please try again."
    }

    if (problem) {
      toast({ title: `${name} not ${done}`, description: problem, variant: "error" })
    }
    setBusyId(null)
    return problem
  }

  function openForm(row: ScheduleRow | null) {
    setEditing(row)
    setFormOpen(true)
  }

  return (
    <>
      <ScheduleList
        kind={kind}
        {...list}
        addAction={
          <Button type="button" variant="outline" disabled={!canAdd} onClick={() => openForm(null)}>
            <CalendarPlus />
            Add schedule
          </Button>
        }
        busyId={busyId}
        onEdit={openForm}
        onActiveChange={(row, isActive) =>
          void run(row.scheduleId, "saved", () => save({ ...toScheduleDraft(row), isActive }, row))
        }
        onDelete={(row) => {
          setDeleting(row)
          setDeleteOpen(true)
        }}
      />
      <ScheduleFormDialog
        kind={kind}
        row={editing}
        programs={programs}
        seasonName={seasonName}
        open={formOpen}
        onOpenChange={setFormOpen}
        onSave={(draft) =>
          run(editing?.scheduleId ?? newScheduleId, "saved", () => save(draft, editing))
        }
      />
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent {...returnFocus}>
          <DialogHeader>
            <DialogTitle>Delete {name.toLowerCase()}</DialogTitle>
            <DialogDescription>
              Delete {deleting?.programName} on {deleting?.scheduleLabel}? Session history from this
              schedule will be retained.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!deleting || Boolean(busyId)}
              onClick={async () => {
                if (!deleting) return
                const problem = await run(deleting.scheduleId, "deleted", () => remove(deleting))
                if (!problem) setDeleteOpen(false)
              }}
            >
              {deleting && busyId === deleting.scheduleId ? "Deleting" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
