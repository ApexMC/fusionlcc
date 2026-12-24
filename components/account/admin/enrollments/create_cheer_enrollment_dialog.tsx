"use client"

import * as React from "react"
import { UserPlus } from "lucide-react"
import { useRouter } from "next/navigation"

import { createAdminCheerEnrollment } from "@/app/actions/cheer-enrollments"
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
  CheerBillingRecord,
} from "@/lib/account/types"

import { newEnrollmentStatusHints, statuses } from "./helpers"

export function CreateCheerEnrollmentDialog({
  athletes,
  teams,
}: {
  athletes: AdminEnrollmentAthleteOption[]
  teams: CheerBillingRecord[]
}) {
  const [open, setOpen] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [athleteId, setAthleteId] = React.useState(athletes[0]?.athleteId ?? "")
  const [teamId, setTeamId] = React.useState(teams[0]?.teamId ?? "")
  const [status, setStatus] = React.useState("approved")
  const router = useRouter()
  const { toast } = useToast()
  const canCreate = Boolean(athletes.length && teams.length)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const result = await createAdminCheerEnrollment({
        athleteId,
        teamId,
        status,
      })

      if (!result.ok) {
        setError(result.message)
        toast({
          title: "Cheer enrollment create failed",
          description: result.message,
          variant: "error",
        })
        return
      }

      toast({
        title: "Cheer enrollment created",
        description: result.message,
        variant: "success",
      })
      setOpen(false)
      router.refresh()
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Please try again."
      setError(message)
      toast({
        title: "Cheer enrollment create failed",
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
            <DialogTitle>Add Cheer Enrollment</DialogTitle>
            <DialogDescription>
              Create a cheer enrollment for an athlete and team.
            </DialogDescription>
          </DialogHeader>
          <div className="my-6 grid gap-4">
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Athlete</span>
              <SmartSelect
                value={athleteId}
                onValueChange={setAthleteId}
                options={athletes.map((athlete) => ({
                  value: athlete.athleteId,
                  label: `${athlete.athleteName} - ${athlete.parentName}`,
                }))}
                searchPlaceholder="Search athletes..."
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Team</span>
              <SmartSelect
                value={teamId}
                onValueChange={setTeamId}
                options={teams.map((team) => ({
                  value: team.teamId,
                  label: team.teamName,
                }))}
                searchPlaceholder="Search teams..."
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Status</span>
              <SmartSelect
                value={status}
                onValueChange={setStatus}
                options={statuses
                  .filter((option) => option !== "all")
                  .map((option) => ({ value: option, label: option }))}
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              />
              {newEnrollmentStatusHints[status] ? (
                <span className="text-xs text-muted-foreground">
                  {newEnrollmentStatusHints[status]}
                  {status === "active"
                    ? " Any class subscription this athlete has is canceled, because cheer covers class fees."
                    : null}
                </span>
              ) : null}
            </label>
            {!canCreate ? (
              <p className="text-sm text-muted-foreground">
                Add at least one athlete and cheer team before creating an
                enrollment.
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
              disabled={loading || !canCreate || !athleteId || !teamId}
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
