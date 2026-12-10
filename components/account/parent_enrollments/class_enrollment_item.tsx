"use client"

import { CalendarClock, CreditCard, Eye, X } from "lucide-react"

import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SmartSelect } from "@/components/ui/smart-select"
import type { ClassScheduleOption, EnrollmentDisplayRecord } from "@/lib/account/types"

function StatusLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-row gap-2">
      <p className="text-sm text-zinc-900 dark:text-zinc-50">{label}</p>
      {children}
    </div>
  )
}

export function ClassEnrollmentItem({
  enrollment,
  classPaymentWaived,
  canStartSubscription,
  needsScheduleSelection,
  scheduleOptions,
  selectedScheduleId,
  busyKey,
  canPay,
  canManage,
  onView,
  onPay,
  onCancel,
  onScheduleChange,
  onScheduleSave,
}: {
  enrollment: EnrollmentDisplayRecord
  classPaymentWaived: boolean
  canStartSubscription: boolean
  needsScheduleSelection: boolean
  scheduleOptions: ClassScheduleOption[]
  selectedScheduleId: string
  busyKey: string | null
  canPay: boolean
  canManage: boolean
  onView: () => void
  onPay: () => void
  onCancel: () => void
  onScheduleChange: (scheduleId: string) => void
  onScheduleSave: () => void
}) {
  const savingSchedule = busyKey === `schedule-${enrollment.enrollmentId}`
  const waitlisted = enrollment.status === "pending" && Boolean(enrollment.waitlistedAt)

  return (
    <div className="rounded-lg border p-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="mb-3 font-medium text-zinc-900 dark:text-zinc-50">
            {enrollment.className}
            {enrollment.scheduleLabel ? (
              <span className="ml-2 text-sm font-normal text-zinc-600 dark:text-zinc-400">
                {enrollment.scheduleLabel}
              </span>
            ) : null}
            {needsScheduleSelection ? (
              <Badge variant="warning" className="ml-2 align-middle">schedule needed</Badge>
            ) : null}
            {waitlisted ? (
              <Badge variant="warning" className="ml-2 align-middle">waitlisted</Badge>
            ) : null}
          </div>
          <div className="mt-1 flex flex-col gap-2">
            <StatusLine label="Enrollment:">
              <EnrollmentStatusBadge status={enrollment.status} />
            </StatusLine>
            {classPaymentWaived ? (
              <StatusLine label="Payment:">
                <EnrollmentStatusBadge status="payment_not_required" />
              </StatusLine>
            ) : enrollment.subscriptionStatus ? (
              <StatusLine label="Subscription:">
                <EnrollmentStatusBadge status={enrollment.subscriptionStatus} />
              </StatusLine>
            ) : enrollment.status === "approved" ? (
              <StatusLine label="Subscription:">
                <EnrollmentStatusBadge status="ready_to_pay" />
              </StatusLine>
            ) : null}
            {waitlisted ? (
              <p className="text-xs text-muted-foreground">
                This class is full. We&apos;ll approve the request when a spot opens.
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <Button type="button" variant="outline" size="sm" onClick={onView}>
            <Eye />
            View
          </Button>
          {canStartSubscription && canPay ? (
            <Button type="button" size="sm" disabled={Boolean(busyKey)} onClick={onPay}>
              <CreditCard />
              {busyKey === `checkout-${enrollment.enrollmentId}` ? "Opening" : "Pay"}
            </Button>
          ) : null}
          {enrollment.status === "pending" && canManage ? (
            <Button type="button" variant="destructive" size="sm" disabled={Boolean(busyKey)} onClick={onCancel}>
              <X />
              {busyKey === `cancel-${enrollment.enrollmentId}` ? "Canceling" : "Cancel"}
            </Button>
          ) : null}
        </div>
      </div>
      {needsScheduleSelection ? (
        <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
          <div className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
            <CalendarClock className="mt-0.5 size-4 shrink-0" />
            <div>
              <div className="font-medium">Choose a new schedule slot</div>
              <p className="mt-1">Select an available time for {enrollment.className}.</p>
            </div>
          </div>
          {canManage ? (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <SmartSelect
                value={selectedScheduleId}
                disabled={!scheduleOptions.length || savingSchedule}
                onValueChange={onScheduleChange}
                options={
                  scheduleOptions.length
                    ? scheduleOptions.map((option) => ({ value: option.scheduleId, label: option.scheduleLabel }))
                    : [{ value: "", label: "No active times available" }]
                }
                searchPlaceholder="Search schedule slots..."
                className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm text-foreground disabled:opacity-60"
                aria-label={`New schedule slot for ${enrollment.className}`}
              />
              <Button type="button" size="sm" disabled={!selectedScheduleId || savingSchedule} onClick={onScheduleSave}>
                {savingSchedule ? "Saving" : "Save schedule"}
              </Button>
            </div>
          ) : (
            <p className="mt-2 text-xs text-amber-900 dark:text-amber-200">
              Ask the primary parent to choose a time.
            </p>
          )}
          {canManage && !scheduleOptions.length ? (
            <p className="mt-2 text-xs text-amber-900 dark:text-amber-200">
              No active schedule slots are available for this class yet. Please contact us for help.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
