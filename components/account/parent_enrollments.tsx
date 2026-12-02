"use client"

import * as React from "react"
import {
  AlertTriangle,
  CalendarClock,
  CreditCard,
  Eye,
  FileSignature,
  X,
} from "lucide-react"
import { useRouter } from "next/navigation"

import {
  cancelEnrollmentRequest,
  selectEnrollmentScheduleSlot,
} from "@/app/actions/enrollments"
import { CheerContractDialog } from "@/components/account/cheer_contract_dialog"
import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useToast } from "@/components/ui/toast"
import { SmartSelect } from "@/components/ui/smart-select"
import { isClassPaymentWaiverCheerEnrollment } from "@/lib/account/parent-enrollments"
import { organizationTimeZone } from "@/lib/date_keys"
import type {
  CheerEnrollmentDisplayRecord,
  ClassOption,
  ClassScheduleOption,
  EnrollmentDisplayRecord,
  ParentAthleteEnrollment,
} from "@/lib/account/types"

type CheckoutResponse = {
  url?: string
  error?: string
}

function isActiveSubscription(enrollment: {
  subscriptionStatus: string | null
}) {
  return ["active", "trialing", "past_due"].includes(
    enrollment.subscriptionStatus ?? ""
  )
}

function formatDate(value: string | null) {
  if (!value) {
    return "Not available"
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value))
}

function formatCurrentPeriod(start: string | null, end: string | null) {
  if (!start && !end) {
    return "Not started"
  }

  return `${formatDate(start)} to ${formatDate(end)}`
}

function formatBillingDay(day: number) {
  const lastTwoDigits = day % 100
  const suffix =
    lastTwoDigits >= 11 && lastTwoDigits <= 13
      ? "th"
      : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th"

  return `${day}${suffix} of each month`
}

function getScheduleOptions(
  enrollment: EnrollmentDisplayRecord,
  classOptions: ClassOption[]
) {
  if (!enrollment.classId) {
    return [] as ClassScheduleOption[]
  }

  return (
    classOptions.find((option) => option.classId === enrollment.classId)
      ?.schedules ?? []
  )
}

function getDefaultScheduleSelection(
  enrollment: EnrollmentDisplayRecord,
  scheduleOptions: ClassScheduleOption[]
) {
  if (
    enrollment.scheduleId &&
    scheduleOptions.some((option) => option.scheduleId === enrollment.scheduleId)
  ) {
    return enrollment.scheduleId
  }

  return scheduleOptions[0]?.scheduleId ?? ""
}

export function ParentEnrollments({
  athletes,
  classOptions,
}: {
  athletes: ParentAthleteEnrollment[]
  classOptions: ClassOption[]
}) {
  const [busyKey, setBusyKey] = React.useState<string | null>(null)
  const [selectedEnrollment, setSelectedEnrollment] =
    React.useState<EnrollmentDisplayRecord | null>(null)
  const [selectedCheerEnrollment, setSelectedCheerEnrollment] =
    React.useState<CheerEnrollmentDisplayRecord | null>(null)
  const [selectedContractEnrollment, setSelectedContractEnrollment] =
    React.useState<CheerEnrollmentDisplayRecord | null>(null)
  const [signedContractIds, setSignedContractIds] = React.useState<
    Record<string, boolean>
  >({})
  const [scheduleSelections, setScheduleSelections] = React.useState<
    Record<string, string>
  >({})
  const [resolvedSelectionIds, setResolvedSelectionIds] = React.useState<
    Record<string, boolean>
  >({})
  const [cancelTarget, setCancelTarget] =
    React.useState<EnrollmentDisplayRecord | null>(null)
  const router = useRouter()
  const { toast } = useToast()
  const requiredSelectionCount = athletes.reduce(
    (count, athlete) =>
      count +
      athlete.enrollments.filter(
        (enrollment) =>
          enrollment.selectionRequired &&
          !resolvedSelectionIds[enrollment.enrollmentId]
      ).length,
    0
  )
  const contractEnrollment = selectedContractEnrollment
    ? {
        ...selectedContractEnrollment,
        contractSigned:
          selectedContractEnrollment.contractSigned ||
          Boolean(signedContractIds[selectedContractEnrollment.enrollmentId]),
      }
    : null

  async function startCheckout(enrollment: EnrollmentDisplayRecord) {
    setBusyKey(`checkout-${enrollment.enrollmentId}`)

    try {
      const response = await fetch(
        `/api/enrollments/${enrollment.enrollmentId}/checkout`,
        {
          method: "POST",
        }
      )
      const data = (await response.json().catch(() => ({}))) as CheckoutResponse

      if (!response.ok || !data.url) {
        throw new Error(data.error ?? "Checkout session could not be created.")
      }

      window.location.assign(data.url)
    } catch (error) {
      toast({
        title: "Unable to start payment",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
      setBusyKey(null)
    }
  }

  async function startCheerCheckout(enrollment: CheerEnrollmentDisplayRecord) {
    setBusyKey(`cheer-checkout-${enrollment.enrollmentId}`)

    try {
      const response = await fetch(
        `/api/cheer-enrollments/${enrollment.enrollmentId}/checkout`,
        { method: "POST" }
      )
      const data = (await response.json().catch(() => ({}))) as CheckoutResponse

      if (!response.ok || !data.url) {
        throw new Error(data.error ?? "Checkout session could not be created.")
      }

      window.location.assign(data.url)
    } catch (error) {
      toast({
        title: "Unable to start payment",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
      setBusyKey(null)
    }
  }

  async function cancelRequest(enrollment: EnrollmentDisplayRecord) {
    setBusyKey(`cancel-${enrollment.enrollmentId}`)

    try {
      const result = await cancelEnrollmentRequest(enrollment.enrollmentId)

      if (!result.ok) {
        toast({
          title: "Cancel failed",
          description: result.message,
          variant: "error",
        })
        setCancelTarget(null)
        router.refresh()
        return
      }

      setCancelTarget(null)
      toast({
        title: "Request canceled",
        description: result.message,
        variant: "success",
      })
      router.refresh()
    } catch (error) {
      toast({
        title: "Cancel failed",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setBusyKey(null)
    }
  }

  async function updateScheduleSelection(
    enrollment: EnrollmentDisplayRecord,
    selectedScheduleId: string
  ) {
    setBusyKey(`schedule-${enrollment.enrollmentId}`)

    try {
      const result = await selectEnrollmentScheduleSlot({
        enrollmentId: enrollment.enrollmentId,
        scheduleId: selectedScheduleId,
      })

      if (!result.ok) {
        toast({
          title: "Schedule update failed",
          description: result.message,
          variant: "error",
        })
        return
      }

      setResolvedSelectionIds((current) => ({
        ...current,
        [enrollment.enrollmentId]: true,
      }))
      toast({
        title: "Schedule updated",
        description: result.message,
        variant: "success",
      })
      window.dispatchEvent(new Event("account-enrollment-selection-updated"))
      router.refresh()
    } catch (error) {
      toast({
        title: "Schedule update failed",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <section className="w-full max-w-6xl">
      {requiredSelectionCount ? (
        <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <div>
              <div className="font-medium">Schedule selection needed</div>
              <p className="mt-1">
                Choose a new class time for{" "}
                {requiredSelectionCount === 1
                  ? "the enrollment marked below"
                  : `${requiredSelectionCount} enrollments marked below`}
                .
              </p>
            </div>
          </div>
        </div>
      ) : null}
      {!athletes.length ? (
        <Card className="rounded-lg border-dashed bg-white dark:bg-black">
          <CardContent className="py-8 text-sm text-muted-foreground">
            Enrollments will appear here after you add an athlete and request
            a class or cheer tryout.
          </CardContent>
        </Card>
      ) : null}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] gap-4">
        {athletes.map((athlete) => (
          <Card key={athlete.athleteId} className="bg-white dark:bg-black">
            <CardHeader>
              <CardTitle>{athlete.athleteName}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <section
                className="space-y-3"
                aria-labelledby={`${athlete.athleteId}-classes-heading`}
              >
                <h3
                  id={`${athlete.athleteId}-classes-heading`}
                  className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                >
                  Classes
                </h3>
                {athlete.enrollments.length ? (
                  <div className="space-y-3">
                  {athlete.enrollments.map((enrollment) => {
                    const classPaymentWaived = athlete.cheerEnrollments.some(
                      isClassPaymentWaiverCheerEnrollment
                    )
                    const canStartSubscription =
                      !classPaymentWaived &&
                      enrollment.status === "approved" &&
                      !isActiveSubscription(enrollment)
                    const needsScheduleSelection =
                      enrollment.selectionRequired &&
                      !resolvedSelectionIds[enrollment.enrollmentId]
                    const scheduleOptions = getScheduleOptions(
                      enrollment,
                      classOptions
                    )
                    const selectedScheduleId =
                      scheduleSelections[enrollment.enrollmentId] ??
                      getDefaultScheduleSelection(enrollment, scheduleOptions)

                    return (
                      <div
                        key={enrollment.enrollmentId}
                        className="rounded-lg border p-3"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="font-medium text-zinc-900 dark:text-zinc-50 mb-3">
                              {enrollment.className}
                              {enrollment.scheduleLabel ? (
                                <span className="ml-2 text-sm font-normal text-zinc-600 dark:text-zinc-400">
                                  {enrollment.scheduleLabel}
                                </span>
                              ) : null}
                              {needsScheduleSelection ? (
                                <Badge
                                  variant="warning"
                                  className="ml-2 align-middle"
                                >
                                  schedule needed
                                </Badge>
                              ) : null}
                            </div>
                            <div className="mt-1 flex flex-col gap-2">
                              <div className="flex flex-row gap-2">
                                <p className="text-zinc-900 dark:text-zinc-50 text-sm">
                                  Enrollment:
                                </p>
                                <EnrollmentStatusBadge status={enrollment.status}/>
                              </div>
                              {classPaymentWaived ? (
                                <div className="flex flex-row gap-2">
                                  <p className="text-zinc-900 dark:text-zinc-50 text-sm">
                                    Payment:
                                  </p>
                                  <EnrollmentStatusBadge status="payment_not_required" />
                                </div>
                              ) : enrollment.subscriptionStatus ? (
                                <div className="flex flex-row gap-2">
                                  <p className="text-zinc-900 dark:text-zinc-50 text-sm">
                                    Subscription:
                                  </p>
                                  <EnrollmentStatusBadge status={enrollment.subscriptionStatus}/>
                                </div>
                              ) : enrollment.status === "approved" ? (
                                  <div className="flex flex-row gap-2">
                                    <p className="text-zinc-900 dark:text-zinc-50 text-sm">
                                      Subscription:
                                    </p>
                                    <EnrollmentStatusBadge status="ready_to_pay"/>
                                  </div>
                                  ) : null}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2 sm:justify-end">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedEnrollment(enrollment)}
                            >
                              <Eye />
                              View
                            </Button>
                            {canStartSubscription ? (
                              <Button
                                type="button"
                                size="sm"
                                disabled={Boolean(busyKey)}
                                onClick={() => startCheckout(enrollment)}
                              >
                                <CreditCard />
                                {busyKey ===
                                `checkout-${enrollment.enrollmentId}`
                                  ? "Opening"
                                  : "Pay"}
                              </Button>
                            ) : null}
                            {enrollment.status === "pending" ? (
                              <Button
                                type="button"
                                variant="destructive"
                                size="sm"
                                disabled={Boolean(busyKey)}
                                onClick={() => setCancelTarget(enrollment)}
                              >
                                <X />
                                {busyKey ===
                                `cancel-${enrollment.enrollmentId}`
                                  ? "Canceling"
                                  : "Cancel"}
                              </Button>
                            ) : null}
                          </div>
                        </div>
                        {needsScheduleSelection ? (
                          <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                            <div className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
                              <CalendarClock className="mt-0.5 size-4 shrink-0" />
                              <div>
                                <div className="font-medium">
                                  Choose a new schedule slot
                                </div>
                                <p className="mt-1">
                                  Select an available time for{" "}
                                  {enrollment.className}.
                                </p>
                              </div>
                            </div>
                            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                              <SmartSelect
                                value={selectedScheduleId}
                                disabled={
                                  !scheduleOptions.length ||
                                  busyKey ===
                                    `schedule-${enrollment.enrollmentId}`
                                }
                                onValueChange={(value) =>
                                  setScheduleSelections((current) => ({
                                    ...current,
                                    [enrollment.enrollmentId]: value,
                                  }))
                                }
                                options={
                                  scheduleOptions.length
                                    ? scheduleOptions.map((option) => ({
                                        value: option.scheduleId,
                                        label: option.scheduleLabel,
                                      }))
                                    : [
                                        {
                                          value: "",
                                          label: "No active times available",
                                        },
                                      ]
                                }
                                searchPlaceholder="Search schedule slots..."
                                className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm text-foreground disabled:opacity-60"
                                aria-label={`New schedule slot for ${enrollment.className}`}
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  !selectedScheduleId ||
                                  busyKey ===
                                    `schedule-${enrollment.enrollmentId}`
                                }
                                onClick={() =>
                                  updateScheduleSelection(
                                    enrollment,
                                    selectedScheduleId
                                  )
                                }
                              >
                                {busyKey ===
                                `schedule-${enrollment.enrollmentId}`
                                  ? "Saving"
                                  : "Save schedule"}
                              </Button>
                            </div>
                            {!scheduleOptions.length ? (
                              <p className="mt-2 text-xs text-amber-900 dark:text-amber-200">
                                No active schedule slots are available for this
                                class yet. Please contact us for help.
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                    No class enrollments yet.
                  </div>
                )}
              </section>

              <section
                className="space-y-3"
                aria-labelledby={`${athlete.athleteId}-cheer-heading`}
              >
                <h3
                  id={`${athlete.athleteId}-cheer-heading`}
                  className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                >
                  Cheer Teams
                </h3>
                {athlete.cheerEnrollments.length ? (
                  <div className="space-y-3">
                    {athlete.cheerEnrollments.map((enrollment) => {
                      const contractSigned =
                        enrollment.contractSigned ||
                        Boolean(signedContractIds[enrollment.enrollmentId])
                      const canStartSubscription =
                        enrollment.status === "approved" &&
                        contractSigned &&
                        !enrollment.tuitionSubscriptionId &&
                        !enrollment.feeSubscriptionId
                      const canReviewContract = ["approved", "active"].includes(
                        enrollment.status
                      )

                      return (
                        <div
                          key={enrollment.enrollmentId}
                          className="rounded-lg border p-3"
                        >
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
                                <div className="flex flex-row gap-2">
                                  <p className="text-sm text-zinc-900 dark:text-zinc-50">
                                    Enrollment:
                                  </p>
                                  <EnrollmentStatusBadge
                                    status={enrollment.status}
                                  />
                                </div>
                                {enrollment.subscriptionStatus ? (
                                  <div className="flex flex-row gap-2">
                                    <p className="text-sm text-zinc-900 dark:text-zinc-50">
                                      Subscriptions:
                                    </p>
                                    <EnrollmentStatusBadge
                                      status={enrollment.subscriptionStatus}
                                    />
                                  </div>
                                ) : enrollment.status === "approved" ? (
                                  <div className="flex flex-row gap-2">
                                    <p className="text-sm text-zinc-900 dark:text-zinc-50">
                                      Subscriptions:
                                    </p>
                                    {contractSigned ? (
                                      <EnrollmentStatusBadge status="ready_to_pay" />
                                    ) : (
                                      <Badge variant="warning">
                                        contract required
                                      </Badge>
                                    )}
                                  </div>
                                ) : null}
                                <div className="flex flex-row gap-2">
                                  <p className="text-sm text-zinc-900 dark:text-zinc-50">
                                    Contract:
                                  </p>
                                  <Badge
                                    variant={contractSigned ? "success" : "warning"}
                                  >
                                    {contractSigned ? "signed" : "signature required"}
                                  </Badge>
                                </div>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2 sm:justify-end">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  setSelectedCheerEnrollment(enrollment)
                                }
                              >
                                <Eye />
                                View
                              </Button>
                              {canReviewContract ? (
                                <Button
                                  type="button"
                                  variant={contractSigned ? "outline" : "default"}
                                  size="sm"
                                  onClick={() =>
                                    setSelectedContractEnrollment(enrollment)
                                  }
                                >
                                  <FileSignature />
                                  {contractSigned ? "View contract" : "Review & sign"}
                                </Button>
                              ) : null}
                              {canStartSubscription ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={Boolean(busyKey)}
                                  onClick={() =>
                                    startCheerCheckout(enrollment)
                                  }
                                >
                                  <CreditCard />
                                  {busyKey ===
                                  `cheer-checkout-${enrollment.enrollmentId}`
                                    ? "Opening"
                                    : "Pay"}
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                    No cheer team enrollments yet.
                  </div>
                )}
              </section>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog
        open={Boolean(selectedEnrollment)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedEnrollment(null)
          }
        }}
      >
        <DialogContent>
          {selectedEnrollment ? (
            <>
              <DialogHeader>
                <DialogTitle>{selectedEnrollment.className}</DialogTitle>
                <DialogDescription>
                  Enrollment #{selectedEnrollment.enrollmentId}
                </DialogDescription>
              </DialogHeader>
              <dl className="grid gap-3 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Athlete</dt>
                  <dd>{selectedEnrollment.athleteName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Enrollment status</dt>
                  <dd>
                    <EnrollmentStatusBadge status={selectedEnrollment.status} />
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Subscription status</dt>
                  <dd>
                    {selectedEnrollment.subscriptionStatus ? (
                      <EnrollmentStatusBadge
                        status={selectedEnrollment.subscriptionStatus}
                      />
                    ) : (
                      "Not started"
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Payment status</dt>
                  <dd>
                    {selectedEnrollment.paymentStatus === "payment_not_required" ? (
                      <EnrollmentStatusBadge status="payment_not_required" />
                    ) : selectedEnrollment.paymentStatus ?? "Not available"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Current period</dt>
                  <dd className="text-right">
                    {formatCurrentPeriod(
                      selectedEnrollment.currentPeriodStart,
                      selectedEnrollment.currentPeriodEnd
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Billing day</dt>
                  <dd>
                    {selectedEnrollment.billingDay
                      ? formatBillingDay(selectedEnrollment.billingDay)
                      : "Not configured"}
                  </dd>
                </div>
              </dl>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(selectedCheerEnrollment)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedCheerEnrollment(null)
          }
        }}
      >
        <DialogContent>
          {selectedCheerEnrollment ? (
            <>
              <DialogHeader>
                <DialogTitle>{selectedCheerEnrollment.teamName}</DialogTitle>
                <DialogDescription>
                  Cheer enrollment #{selectedCheerEnrollment.enrollmentId}
                </DialogDescription>
              </DialogHeader>
              <dl className="grid gap-3 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Athlete</dt>
                  <dd>{selectedCheerEnrollment.athleteName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Schedule</dt>
                  <dd className="text-right">
                    {selectedCheerEnrollment.scheduleLabel ?? "Not assigned"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Enrollment status</dt>
                  <dd>
                    <EnrollmentStatusBadge
                      status={selectedCheerEnrollment.status}
                    />
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">
                    Subscription status
                  </dt>
                  <dd>
                    {selectedCheerEnrollment.subscriptionStatus ? (
                      <EnrollmentStatusBadge
                        status={selectedCheerEnrollment.subscriptionStatus}
                      />
                    ) : (
                      "Not started"
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Payment status</dt>
                  <dd>
                    {selectedCheerEnrollment.paymentStatus ?? "Not available"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Cheer contract</dt>
                  <dd>
                    <Badge
                      variant={
                        selectedCheerEnrollment.contractSigned ||
                        signedContractIds[selectedCheerEnrollment.enrollmentId]
                          ? "success"
                          : "warning"
                      }
                    >
                      {selectedCheerEnrollment.contractSigned ||
                      signedContractIds[selectedCheerEnrollment.enrollmentId]
                        ? "Signed"
                        : "Signature required"}
                    </Badge>
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Current period</dt>
                  <dd className="text-right">
                    {formatCurrentPeriod(
                      selectedCheerEnrollment.currentPeriodStart,
                      selectedCheerEnrollment.currentPeriodEnd
                    )}
                  </dd>
                </div>
              </dl>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open && !busyKey) {
            setCancelTarget(null)
          }
        }}
      >
        <DialogContent showCloseButton={!busyKey}>
          <DialogHeader>
            <DialogTitle>Cancel enrollment request?</DialogTitle>
            <DialogDescription>
              {cancelTarget
                ? `This removes the pending request for ${cancelTarget.athleteName} in ${cancelTarget.className}. You can submit a new request later.`
                : null}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(busyKey)}
              onClick={() => setCancelTarget(null)}
            >
              Keep request
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={Boolean(busyKey) || !cancelTarget}
              onClick={() => cancelTarget && void cancelRequest(cancelTarget)}
            >
              <X />
              {cancelTarget && busyKey === `cancel-${cancelTarget.enrollmentId}`
                ? "Canceling"
                : "Cancel request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {contractEnrollment ? (
        <CheerContractDialog
          enrollment={contractEnrollment}
          open
          onOpenChange={(open) => {
            if (!open) {
              setSelectedContractEnrollment(null)
            }
          }}
          onSigned={(enrollmentId) => {
            setSignedContractIds((current) => ({
              ...current,
              [enrollmentId]: true,
            }))
            router.refresh()
          }}
        />
      ) : null}
    </section>
  )
}
