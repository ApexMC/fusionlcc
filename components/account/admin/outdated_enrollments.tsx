"use client"

import * as React from "react"
import Link from "next/link"
import { RefreshCw } from "lucide-react"

import { updateOutdatedEnrollment } from "@/app/actions/outdated-enrollments"
import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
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
import type { OutdatedEnrollment } from "@/lib/account/outdated-enrollments"

const enrollmentKey = (enrollment: OutdatedEnrollment) => `${enrollment.kind}:${enrollment.enrollmentId}`

export function OutdatedEnrollments({ enrollments }: { enrollments: OutdatedEnrollment[] }) {
  const [busyKey, setBusyKey] = React.useState<string | null>(null)
  const [confirming, setConfirming] = React.useState<OutdatedEnrollment | null>(null)
  const { toast } = useToast()

  async function update(enrollment: OutdatedEnrollment) {
    setBusyKey(enrollmentKey(enrollment))

    try {
      const result = await updateOutdatedEnrollment({ kind: enrollment.kind, enrollmentId: enrollment.enrollmentId })
      toast({
        title: result.ok ? "Enrollment updated" : "Update failed",
        description: result.message,
        variant: result.ok ? "success" : "error",
      })
    } catch (error) {
      toast({
        title: "Update failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setBusyKey(null)
      setConfirming(null)
    }
  }

  return (
    <>
      <ul className="divide-y rounded-lg border">
        {enrollments.map((enrollment) => {
          const updating = busyKey === enrollmentKey(enrollment)

          return (
            <li key={enrollmentKey(enrollment)} className="flex flex-col gap-3 p-3 text-sm sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{enrollment.athleteName}, {enrollment.programName}</span>
                  <EnrollmentStatusBadge status={enrollment.status} />
                </div>
                {enrollment.parentId ? (
                  <Link
                    href={`/account/admin/customers/${encodeURIComponent(enrollment.parentId)}`}
                    className="text-xs underline"
                  >
                    {enrollment.parentName}&apos;s family
                  </Link>
                ) : (
                  <div className="text-xs text-muted-foreground">{enrollment.parentName}</div>
                )}
                <p>{enrollment.difference}</p>
                <p className="text-muted-foreground">
                  {enrollment.outcome ? `Updating: ${enrollment.outcome}` : "Check this family's billing in Stripe."}
                </p>
              </div>
              {enrollment.outcome ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-10 shrink-0 sm:h-8"
                  disabled={busyKey !== null}
                  aria-label={`Update ${enrollment.athleteName}'s ${enrollment.programName} enrollment from Stripe`}
                  onClick={() => (enrollment.closes ? setConfirming(enrollment) : void update(enrollment))}
                >
                  <RefreshCw className={updating ? "animate-spin" : undefined} />
                  {updating ? "Updating" : enrollment.closes ? "Update…" : "Update"}
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>
      <Dialog open={Boolean(confirming)} onOpenChange={(open) => { if (!open && !busyKey) setConfirming(null) }}>
        {confirming ? (
          <DialogContent showCloseButton={!busyKey}>
            <DialogHeader>
              <DialogTitle>Cancel this enrollment?</DialogTitle>
              <DialogDescription>
                {confirming.athleteName}&apos;s {confirming.programName} enrollment will be canceled to match Stripe, and
                they lose their spot.
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              {confirming.difference} To keep them enrolled, set the enrollment to Approved on the Enrollments page
              instead, and the family can pay again.
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={Boolean(busyKey)} onClick={() => setConfirming(null)}>
                Go back
              </Button>
              <Button type="button" variant="destructive" disabled={Boolean(busyKey)} onClick={() => void update(confirming)}>
                {busyKey ? "Updating" : "Cancel enrollment"}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  )
}
