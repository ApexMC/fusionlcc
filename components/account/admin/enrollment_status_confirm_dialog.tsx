"use client"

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

export type EnrollmentStatusChangeRequest = {
  enrollmentId: string
  athleteName: string
  programName: string
  nextStatus: string
  /** The parent receives an email about this change. */
  notifiesParent: boolean
  /** The enrollment has Stripe billing saved, which this change ends. */
  hasSubscription: boolean
  /** Cheer covers class fees, so this change ends the athlete's class billing. */
  cancelsClassBilling: boolean
}

const confirmedStatuses = new Set(["denied", "canceled"])

// Denying or canceling is easy to pick by mistake from a status menu, may
// email the family, and ends Stripe billing for good, so it is confirmed first.
export function requiresStatusChangeConfirmation(nextStatus: string) {
  return confirmedStatuses.has(nextStatus.trim().toLowerCase())
}

export function EnrollmentStatusConfirmDialog({
  kind,
  request,
  busy,
  onCancel,
  onConfirm,
}: {
  kind: "class" | "cheer"
  request: EnrollmentStatusChangeRequest | null
  busy: boolean
  onCancel: () => void
  onConfirm: (request: EnrollmentStatusChangeRequest) => void
}) {
  const denying = request?.nextStatus === "denied"
  const activating = request?.nextStatus === "active"
  const returnFocus = useReturnFocus()

  return (
    <Dialog
      open={Boolean(request)}
      onOpenChange={(open) => {
        if (!open && !busy) {
          onCancel()
        }
      }}
    >
      <DialogContent showCloseButton={!busy} {...returnFocus}>
        <DialogHeader>
          <DialogTitle>
            {activating ? "Make enrollment active?" : denying ? "Deny enrollment?" : "Cancel enrollment?"}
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
        {request?.cancelsClassBilling ? (
          <p
            role="note"
            className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200"
          >
            Cheer covers class fees, so this also cancels {request.athleteName}&apos;s
            class subscription in Stripe right away. Class billing cannot be
            restarted without a new checkout, and past payments are not refunded.
          </p>
        ) : null}
        {request?.hasSubscription && !activating ? (
          <p
            role="note"
            className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200"
          >
            {kind === "cheer"
              ? "This also cancels both the tuition and cheer fee subscriptions in Stripe right away."
              : "This also cancels the subscription in Stripe right away."}{" "}
            Billing cannot be restarted without a new checkout, and past
            payments are not refunded.
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            Keep current status
          </Button>
          <Button
            type="button"
            variant={activating ? "default" : "destructive"}
            disabled={busy || !request}
            onClick={() => request && onConfirm(request)}
          >
            {busy ? "Saving" : activating ? "Make active" : denying ? "Deny enrollment" : "Cancel enrollment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
