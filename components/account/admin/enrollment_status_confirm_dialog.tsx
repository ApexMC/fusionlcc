"use client"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export type EnrollmentStatusChangeRequest = {
  enrollmentId: string
  athleteName: string
  programName: string
  nextStatus: string
  /** The parent receives an email about this change. */
  notifiesParent: boolean
  /** The enrollment has a Stripe subscription that this change leaves running. */
  hasSubscription: boolean
}

const confirmedStatuses = new Set(["denied", "canceled"])

// Denying or canceling is easy to pick by mistake from a status menu, may
// email the family, and never stops Stripe billing, so it is confirmed first.
export function requiresStatusChangeConfirmation(nextStatus: string) {
  return confirmedStatuses.has(nextStatus.trim().toLowerCase())
}

export function EnrollmentStatusConfirmDialog({
  request,
  busy,
  onCancel,
  onConfirm,
}: {
  request: EnrollmentStatusChangeRequest | null
  busy: boolean
  onCancel: () => void
  onConfirm: (request: EnrollmentStatusChangeRequest) => void
}) {
  const denying = request?.nextStatus === "denied"

  return (
    <Dialog
      open={Boolean(request)}
      onOpenChange={(open) => {
        if (!open && !busy) {
          onCancel()
        }
      }}
    >
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>
            {denying ? "Deny enrollment?" : "Cancel enrollment?"}
          </DialogTitle>
          <DialogDescription>
            {request
              ? `${request.athleteName}'s ${request.programName} enrollment will be marked ${request.nextStatus}.`
              : null}
          </DialogDescription>
        </DialogHeader>
        {request?.notifiesParent ? (
          <p className="text-sm">The parent will be emailed about this decision.</p>
        ) : null}
        {request?.hasSubscription ? (
          <p
            role="note"
            className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200"
          >
            This enrollment has a Stripe subscription. Changing the status here
            does not cancel it; cancel the subscription in Stripe if billing
            should stop.
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            Keep current status
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy || !request}
            onClick={() => request && onConfirm(request)}
          >
            {busy ? "Saving" : denying ? "Deny enrollment" : "Cancel enrollment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
