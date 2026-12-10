"use client"

import * as React from "react"
import { ArrowLeftRight } from "lucide-react"

import { reassignEnrollment } from "@/app/actions/enrollments"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { SmartSelect } from "@/components/ui/smart-select"
import { useToast } from "@/components/ui/toast"
import type {
  ClassScheduleDisplayRecord,
  EnrollmentDisplayRecord,
} from "@/lib/account/types"

import {
  getEnrollmentSchedules,
  getFirstScheduleForClass,
  getInitialReassignmentDraft,
  getReassignmentClassOptions,
  type ReassignmentDraft,
} from "./helpers"

export function ReassignEnrollmentDialog({
  enrollment,
  schedules,
  disabled,
  triggerClassName,
  triggerSize = "sm",
  onReassigned,
}: {
  enrollment: EnrollmentDisplayRecord
  schedules: ClassScheduleDisplayRecord[]
  disabled?: boolean
  triggerClassName?: string
  triggerSize?: React.ComponentProps<typeof Button>["size"]
  onReassigned: () => void
}) {
  const enrollmentSchedules = React.useMemo(
    () => getEnrollmentSchedules(schedules),
    [schedules]
  )
  const classOptions = React.useMemo(
    () => getReassignmentClassOptions(enrollmentSchedules),
    [enrollmentSchedules]
  )
  const [open, setOpen] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState<ReassignmentDraft>(() =>
    getInitialReassignmentDraft(enrollment, enrollmentSchedules)
  )
  const { toast } = useToast()
  const selectedClassSchedules = enrollmentSchedules.filter(
    (schedule) => schedule.classId === draft.classId
  )
  const selectedSchedule = enrollmentSchedules.find(
    (schedule) => schedule.scheduleId === draft.scheduleId
  )
  const changed = selectedSchedule?.scheduleId !== enrollment.scheduleId
  const canSubmit = Boolean(
    selectedSchedule && changed && draft.confirmed && !loading
  )

  function resetDraft() {
    setDraft(getInitialReassignmentDraft(enrollment, enrollmentSchedules))
    setError(null)
  }

  function setClassId(classId: string) {
    const nextSchedule = getFirstScheduleForClass(
      enrollmentSchedules,
      classId,
      enrollment.scheduleId
    )

    setDraft({
      classId,
      scheduleId: nextSchedule?.scheduleId ?? "",
      confirmed: false,
    })
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const result = await reassignEnrollment({
        enrollmentId: enrollment.enrollmentId,
        classId: draft.classId,
        scheduleId: draft.scheduleId,
        confirmed: draft.confirmed,
      })

      if (!result.ok) {
        setError(result.message)
        toast({
          title: "Reassignment failed",
          description: result.message,
          variant: "error",
        })
        return
      }

      toast({
        title: "Enrollment reassigned",
        description: result.message,
        variant: "success",
      })
      setOpen(false)
      resetDraft()
      onReassigned()
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Please try again."
      setError(message)
      toast({
        title: "Reassignment failed",
        description: message,
        variant: "error",
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)

        if (nextOpen) {
          resetDraft()
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size={triggerSize}
          className={triggerClassName}
          disabled={disabled}
        >
          <ArrowLeftRight />
          Re-Assign
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Re-Assign Enrollment</DialogTitle>
            <DialogDescription>
              Move {enrollment.athleteName} to a new class schedule.
            </DialogDescription>
          </DialogHeader>
          <div className="my-6 grid gap-4">
            <div className="rounded-lg border bg-muted/40 p-3 text-sm">
              <div className="text-xs font-medium text-muted-foreground">
                Current assignment
              </div>
              <div className="mt-1 font-medium">{enrollment.className}</div>
              {enrollment.scheduleLabel ? (
                <div className="text-muted-foreground">
                  {enrollment.scheduleLabel}
                </div>
              ) : null}
            </div>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">New Class</span>
              <SmartSelect
                value={draft.classId}
                onValueChange={setClassId}
                options={classOptions.map((option) => ({
                  value: option.classId,
                  label: option.className,
                }))}
                searchPlaceholder="Search classes..."
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">New Class Schedule</span>
              <SmartSelect
                value={draft.scheduleId}
                onValueChange={(value) =>
                  setDraft((current) => ({
                    ...current,
                    scheduleId: value,
                    confirmed: false,
                  }))
                }
                options={
                  selectedClassSchedules.length
                    ? selectedClassSchedules.map((schedule) => ({
                        value: schedule.scheduleId,
                        label: schedule.scheduleLabel,
                      }))
                    : [{ value: "", label: "No active schedules" }]
                }
                searchPlaceholder="Search schedules..."
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
                disabled={!selectedClassSchedules.length}
              />
            </label>
            {selectedSchedule ? (
              <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                <div className="text-xs font-medium text-muted-foreground">
                  New assignment
                </div>
                <div className="mt-1 font-medium">
                  {selectedSchedule.className}
                </div>
                <div className="text-muted-foreground">
                  {selectedSchedule.scheduleLabel}
                </div>
              </div>
            ) : null}
            {!classOptions.length ? (
              <p className="text-sm text-muted-foreground">
                Add an active class schedule in the active season before
                reassigning enrollments.
              </p>
            ) : null}
            {selectedSchedule && !changed ? (
              <p className="text-sm text-muted-foreground">
                Choose a different class schedule before reassigning.
              </p>
            ) : null}
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.confirmed}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    confirmed: event.target.checked,
                  }))
                }
                className="mt-0.5 size-4"
              />
              <span>
                I understand this will update the parent&apos;s Stripe subscription
                when this enrollment has one.
              </span>
            </label>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit}>
              <ArrowLeftRight />
              {loading ? "Reassigning" : "Confirm Re-Assign"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
