"use client"

import { CreditCard, Eye, FileSignature } from "lucide-react"

import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import type { CheerEnrollmentDisplayRecord } from "@/lib/account/types"

function StatusLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-row gap-2">
      <p className="text-sm text-zinc-900 dark:text-zinc-50">{label}</p>
      {children}
    </div>
  )
}

export function CheerEnrollmentItem({
  enrollment,
  contractSigned,
  busyKey,
  canPay,
  canManage,
  onView,
  onReviewContract,
  onPay,
}: {
  enrollment: CheerEnrollmentDisplayRecord
  contractSigned: boolean
  busyKey: string | null
  canPay: boolean
  canManage: boolean
  onView: () => void
  onReviewContract: () => void
  onPay: () => void
}) {
  // A re-approved enrollment can still list subscriptions that have ended.
  const hasBilling =
    Boolean(enrollment.tuitionSubscriptionId || enrollment.feeSubscriptionId) &&
    !isEndedSubscription(enrollment.subscriptionStatus ?? "")
  const canStartSubscription =
    enrollment.status === "approved" && contractSigned && !hasBilling
  // Anyone may read a signed contract; signing needs full access.
  const canReviewContract =
    ["approved", "active"].includes(enrollment.status) && (contractSigned || canManage)

  return (
    <div className="rounded-lg border p-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="mb-3 font-medium text-zinc-900 dark:text-zinc-50">
            {enrollment.teamName}
            {enrollment.scheduleLabel ? (
              <span className="ml-2 text-sm font-normal text-zinc-600 dark:text-zinc-400">
                {enrollment.scheduleLabel}
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-col gap-2">
            <StatusLine label="Enrollment:">
              <EnrollmentStatusBadge status={enrollment.status} />
            </StatusLine>
            {enrollment.subscriptionStatus ? (
              <StatusLine label="Subscriptions:">
                <EnrollmentStatusBadge status={enrollment.subscriptionStatus} />
              </StatusLine>
            ) : enrollment.status === "approved" ? (
              <StatusLine label="Subscriptions:">
                {contractSigned ? (
                  <EnrollmentStatusBadge status="ready_to_pay" />
                ) : (
                  <Badge variant="warning">contract required</Badge>
                )}
              </StatusLine>
            ) : null}
            <StatusLine label="Contract:">
              <Badge variant={contractSigned ? "success" : "warning"}>
                {contractSigned ? "signed" : "signature required"}
              </Badge>
            </StatusLine>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <Button type="button" variant="outline" size="sm" onClick={onView}>
            <Eye />
            View
          </Button>
          {canReviewContract ? (
            <Button type="button" variant={contractSigned ? "outline" : "default"} size="sm" onClick={onReviewContract}>
              <FileSignature />
              {contractSigned ? "View contract" : "Review & sign"}
            </Button>
          ) : null}
          {canStartSubscription && canPay ? (
            <Button type="button" size="sm" disabled={Boolean(busyKey)} onClick={onPay}>
              <CreditCard />
              {busyKey === `cheer-checkout-${enrollment.enrollmentId}` ? "Opening" : "Pay"}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
