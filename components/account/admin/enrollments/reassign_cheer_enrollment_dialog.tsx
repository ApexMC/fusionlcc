"use client"

import * as React from "react"
import { ArrowLeftRight } from "lucide-react"

import { reassignCheerEnrollment } from "@/app/actions/cheer-enrollments"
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
import { SmartSelect } from "@/components/ui/smart-select"
import { useToast } from "@/components/ui/toast"
import type {
  CheerBillingRecord,
  CheerEnrollmentDisplayRecord,
} from "@/lib/account/types"

import { getCheerTeamOptions, getInitialCheerReassignmentTeamId } from "./helpers"
import { useReturnFocus } from "./use_return_focus"

export function ReassignCheerEnrollmentDialog({
  open,
  onOpenChange,
  ...formProps
}: {
  enrollment: CheerEnrollmentDisplayRecord
  teams: CheerBillingRecord[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onReassigned: () => void
}) {
  const returnFocus = useReturnFocus()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" {...returnFocus}>
        {/* Unmounts with the dialog, so every opening starts from a clean draft. */}
        <ReassignCheerEnrollmentForm {...formProps} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function ReassignCheerEnrollmentForm({
  enrollment,
  teams,
  onDone,
  onReassigned,
}: {
  enrollment: CheerEnrollmentDisplayRecord
  teams: CheerBillingRecord[]
  onDone: () => void
  onReassigned: () => void
}) {
  const teamOptions = React.useMemo(() => getCheerTeamOptions(teams), [teams])
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [teamId, setTeamId] = React.useState(() =>
    getInitialCheerReassignmentTeamId(enrollment, teams)
  )
  const [confirmed, setConfirmed] = React.useState(false)
  const { toast } = useToast()
  const selectedTeam = teams.find((team) => team.teamId === teamId)
  const changed = Boolean(teamId && teamId !== enrollment.teamId)
  const canSubmit = Boolean(changed && confirmed && !loading)

  function chooseTeam(nextTeamId: string) {
    setTeamId(nextTeamId)
    setConfirmed(false)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const result = await reassignCheerEnrollment({
        enrollmentId: enrollment.enrollmentId,
        teamId,
        confirmed,
      })

      if (!result.ok) {
        setError(result.message)
        toast({
          title: "Cheer reassignment failed",
          description: result.message,
          variant: "error",
        })
        return
      }

      toast({
        title: "Cheer enrollment reassigned",
        description: result.message,
        variant: "success",
      })
      onDone()
      onReassigned()
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Please try again."
      setError(message)
      toast({
        title: "Cheer reassignment failed",
        description: message,
        variant: "error",
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Re-Assign Cheer Enrollment</DialogTitle>
        <DialogDescription>
          Move {enrollment.athleteName} to a new cheer team.
        </DialogDescription>
      </DialogHeader>
      <div className="my-6 grid gap-4">
        <div className="rounded-lg border bg-muted/40 p-3 text-sm">
          <div className="text-xs font-medium text-muted-foreground">
            Current assignment
          </div>
          <div className="mt-1 font-medium">{enrollment.teamName}</div>
          {enrollment.scheduleLabel ? (
            <div className="text-muted-foreground">
              {enrollment.scheduleLabel}
            </div>
          ) : null}
        </div>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">New Cheer Team</span>
          <SmartSelect
            value={teamId}
            onValueChange={chooseTeam}
            options={teamOptions}
            searchPlaceholder="Search cheer teams..."
            className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
          />
        </label>
        {selectedTeam ? (
          <div className="rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="text-xs font-medium text-muted-foreground">
              New assignment
            </div>
            <div className="mt-1 font-medium">{selectedTeam.teamName}</div>
          </div>
        ) : null}
        {!teamOptions.length ? (
          <p className="text-sm text-muted-foreground">
            Add a cheer team before reassigning enrollments.
          </p>
        ) : null}
        {teamId && !changed ? (
          <p className="text-sm text-muted-foreground">
            Choose a different cheer team before reassigning.
          </p>
        ) : null}
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            className="mt-0.5 size-4"
          />
          <span>
            I understand this will update the parent&apos;s tuition and cheer
            fee Stripe subscriptions when this enrollment has them.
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
  )
}
