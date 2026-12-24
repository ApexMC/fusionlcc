"use client"

import * as React from "react"
import { UserPlus } from "lucide-react"
import { useRouter } from "next/navigation"

import { createAdminEnrollment } from "@/app/actions/enrollments"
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
  AdminEnrollmentAthleteOption,
  ClassScheduleDisplayRecord,
} from "@/lib/account/types"

import {
  getAthleteParentId,
  getCreateDraft,
  getEnrollmentSchedules,
  newEnrollmentStatusHints,
  statuses,
  type CreateEnrollmentDraft,
} from "./helpers"

export function CreateEnrollmentDialog({
  athletes,
  schedules,
}: {
  athletes: AdminEnrollmentAthleteOption[]
  schedules: ClassScheduleDisplayRecord[]
}) {
  const enrollmentSchedules = React.useMemo(
    () => getEnrollmentSchedules(schedules),
    [schedules]
  )
  const [open, setOpen] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState<CreateEnrollmentDraft>(() =>
    getCreateDraft(athletes, enrollmentSchedules)
  )
  const router = useRouter()
  const { toast } = useToast()
  const canCreate = Boolean(athletes.length && enrollmentSchedules.length)
  const selectedAthleteHasParent = Boolean(draft.parentId)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const result = await createAdminEnrollment(draft)

      if (!result.ok) {
        setError(result.message)
        toast({
          title: "Enrollment create failed",
          description: result.message,
          variant: "error",
        })
        return
      }

      toast({
        title: "Enrollment created",
        description: result.message,
        variant: "success",
      })
      setDraft(getCreateDraft(athletes, enrollmentSchedules))
      setOpen(false)
      router.refresh()
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Please try again."
      setError(message)
      toast({
        title: "Enrollment create failed",
        description: message,
        variant: "error",
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <UserPlus />
          Add enrollment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Add Enrollment</DialogTitle>
            <DialogDescription>
              Create an enrollment for an athlete.
            </DialogDescription>
          </DialogHeader>
          <div className="my-6 grid gap-4">
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Athlete</span>
              <SmartSelect
                value={draft.athleteId}
                onValueChange={(athleteId) => {
                  setDraft((current) => ({
                    ...current,
                    athleteId,
                    parentId: getAthleteParentId(athletes, athleteId),
                  }))
                }}
                options={athletes.map((athlete) => ({
                  value: athlete.athleteId,
                  label: `${athlete.athleteName} - ${athlete.parentName}`,
                }))}
                searchPlaceholder="Search athletes..."
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Class Schedule</span>
              <SmartSelect
                value={draft.scheduleId}
                onValueChange={(value) =>
                  setDraft((current) => ({
                    ...current,
                    scheduleId: value,
                  }))
                }
                options={enrollmentSchedules.map((schedule) => ({
                  value: schedule.scheduleId,
                  label: `${schedule.className} - ${schedule.scheduleLabel}`,
                }))}
                searchPlaceholder="Search class schedules..."
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Status</span>
              <SmartSelect
                value={draft.status}
                onValueChange={(value) =>
                  setDraft((current) => ({
                    ...current,
                    status: value,
                  }))
                }
                options={statuses
                  .filter((option) => option !== "all")
                  .map((option) => ({ value: option, label: option }))}
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              />
              {newEnrollmentStatusHints[draft.status] ? (
                <span className="text-xs text-muted-foreground">
                  {newEnrollmentStatusHints[draft.status]}
                </span>
              ) : null}
            </label>
            {!canCreate ? (
              <p className="text-sm text-muted-foreground">
                Add at least one athlete and active class schedule before
                creating enrollments.
              </p>
            ) : null}
            {canCreate && !selectedAthleteHasParent ? (
              <p className="text-sm text-muted-foreground">
                This athlete does not have a linked parent account.
              </p>
            ) : null}
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              disabled={
                loading ||
                !canCreate ||
                !draft.athleteId ||
                !draft.parentId ||
                !draft.scheduleId
              }
            >
              <UserPlus />
              {loading ? "Creating" : "Create Enrollment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
