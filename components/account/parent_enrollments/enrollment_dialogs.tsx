"use client"

import { X } from "lucide-react"

import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type {
  CheerEnrollmentDisplayRecord,
  EnrollmentDisplayRecord,
} from "@/lib/account/types"

import { formatBillingDay, formatCurrentPeriod } from "./helpers"

function DetailRow({ label, children, alignEnd = false }: { label: string; children: React.ReactNode; alignEnd?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={alignEnd ? "text-right" : undefined}>{children}</dd>
    </div>
  )
}

export function ClassEnrollmentDetailsDialog({
  enrollment,
  onClose,
}: {
  enrollment: EnrollmentDisplayRecord | null
  onClose: () => void
}) {
  return (
    <Dialog open={Boolean(enrollment)} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        {enrollment ? (
          <>
            <DialogHeader>
              <DialogTitle>{enrollment.className}</DialogTitle>
              <DialogDescription>Enrollment #{enrollment.enrollmentId}</DialogDescription>
            </DialogHeader>
            <dl className="grid gap-3 text-sm">
              <DetailRow label="Athlete">{enrollment.athleteName}</DetailRow>
              <DetailRow label="Enrollment status">
                <EnrollmentStatusBadge status={enrollment.status} />
              </DetailRow>
              {enrollment.waitlistedAt && enrollment.status === "pending" ? (
                <DetailRow label="Waitlist">
                  <Badge variant="warning">On the waitlist</Badge>
                </DetailRow>
              ) : null}
              <DetailRow label="Subscription status">
                {enrollment.subscriptionStatus ? (
                  <EnrollmentStatusBadge status={enrollment.subscriptionStatus} />
                ) : "Not started"}
              </DetailRow>
              <DetailRow label="Payment status">
                {enrollment.paymentStatus === "payment_not_required" ? (
                  <EnrollmentStatusBadge status="payment_not_required" />
                ) : enrollment.paymentStatus ?? "Not available"}
              </DetailRow>
              <DetailRow label="Current period" alignEnd>
                {formatCurrentPeriod(enrollment.currentPeriodStart, enrollment.currentPeriodEnd)}
              </DetailRow>
              <DetailRow label="Billing day">
                {enrollment.billingDay ? formatBillingDay(enrollment.billingDay) : "Not configured"}
              </DetailRow>
            </dl>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export function CheerEnrollmentDetailsDialog({
  enrollment,
  contractSigned,
  onClose,
}: {
  enrollment: CheerEnrollmentDisplayRecord | null
  contractSigned: boolean
  onClose: () => void
}) {
  return (
    <Dialog open={Boolean(enrollment)} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        {enrollment ? (
          <>
            <DialogHeader>
              <DialogTitle>{enrollment.teamName}</DialogTitle>
              <DialogDescription>Cheer enrollment #{enrollment.enrollmentId}</DialogDescription>
            </DialogHeader>
            <dl className="grid gap-3 text-sm">
              <DetailRow label="Athlete">{enrollment.athleteName}</DetailRow>
              <DetailRow label="Schedule" alignEnd>{enrollment.scheduleLabel ?? "Not assigned"}</DetailRow>
              <DetailRow label="Enrollment status">
                <EnrollmentStatusBadge status={enrollment.status} />
              </DetailRow>
              <DetailRow label="Subscription status">
                {enrollment.subscriptionStatus ? (
                  <EnrollmentStatusBadge status={enrollment.subscriptionStatus} />
                ) : "Not started"}
              </DetailRow>
              <DetailRow label="Payment status">{enrollment.paymentStatus ?? "Not available"}</DetailRow>
              <DetailRow label="Cheer contract">
                <Badge variant={contractSigned ? "success" : "warning"}>
                  {contractSigned ? "Signed" : "Signature required"}
                </Badge>
              </DetailRow>
              <DetailRow label="Current period" alignEnd>
                {formatCurrentPeriod(enrollment.currentPeriodStart, enrollment.currentPeriodEnd)}
              </DetailRow>
            </dl>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export function CancelRequestDialog({
  target,
  busy,
  canceling,
  onClose,
  onConfirm,
}: {
  target: EnrollmentDisplayRecord | null
  busy: boolean
  canceling: boolean
  onClose: () => void
  onConfirm: (enrollment: EnrollmentDisplayRecord) => void
}) {
  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>Cancel enrollment request?</DialogTitle>
          <DialogDescription>
            {target
              ? `This removes the pending request for ${target.athleteName} in ${target.className}. You can submit a new request later.`
              : null}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Keep request
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy || !target}
            onClick={() => target && onConfirm(target)}
          >
            <X />
            {canceling ? "Canceling" : "Cancel request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
