"use client"

import * as React from "react"
import {
  Check,
  ChevronDown,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react"
import { useRouter } from "next/navigation"

import { updateEnrollmentAdminStatus } from "@/app/actions/enrollments"
import { CreateEnrollmentDialog } from "@/components/account/admin/enrollments/create_enrollment_dialog"
import { matchesSearch, statuses } from "@/components/account/admin/enrollments/helpers"
import { ReassignEnrollmentDialog } from "@/components/account/admin/enrollments/reassign_enrollment_dialog"
import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import {
  EnrollmentStatusConfirmDialog,
  requiresStatusChangeConfirmation,
  type EnrollmentStatusChangeRequest,
} from "@/components/account/admin/enrollment_status_confirm_dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SmartSelect } from "@/components/ui/smart-select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useToast } from "@/components/ui/toast"
import { formatPhoneNumber } from "@/functions/shared_functions"
import { formatEnrollmentRequestDateTime } from "@/lib/account/enrollment_presentation"
import { withStatusOverride } from "@/lib/account/optimistic"
import type {
  AdminEnrollmentAthleteOption,
  ClassScheduleDisplayRecord,
  EnrollmentDisplayRecord,
} from "@/lib/account/types"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

function WaitlistBadge({ enrollment }: { enrollment: EnrollmentDisplayRecord }) {
  return enrollment.status === "pending" && enrollment.waitlistedAt ? (
    <Badge variant="warning" title="The class was full when this request was made">
      waitlisted
    </Badge>
  ) : null
}

export function EnrollmentManagement({
  enrollments,
  athletes,
  schedules,
}: {
  enrollments: EnrollmentDisplayRecord[]
  athletes: AdminEnrollmentAthleteOption[]
  schedules: ClassScheduleDisplayRecord[]
}) {
  const [query, setQuery] = React.useState("")
  const [status, setStatus] = React.useState<(typeof statuses)[number]>("all")
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [expandedPendingEnrollmentId, setExpandedPendingEnrollmentId] =
    React.useState<string | null>(null)
  const [expandedEnrollmentId, setExpandedEnrollmentId] = React.useState<
    string | null
  >(null)
  const [localStatuses, setLocalStatuses] = React.useState<
    Record<string, string>
  >({})
  const [statusChangeRequest, setStatusChangeRequest] =
    React.useState<EnrollmentStatusChangeRequest | null>(null)
  const router = useRouter()
  const { toast } = useToast()

  const visibleEnrollments = React.useMemo(
    () =>
      enrollments.map((enrollment) => ({
        ...enrollment,
        status: localStatuses[enrollment.enrollmentId] ?? enrollment.status,
      })),
    [enrollments, localStatuses]
  )

  const filteredEnrollments = React.useMemo(
    () =>
      visibleEnrollments.filter(
        (enrollment) =>
          (status === "all" || enrollment.status === status) &&
          matchesSearch(enrollment, query)
      ),
    [query, status, visibleEnrollments]
  )

  const pendingEnrollments = React.useMemo(
    () =>
      visibleEnrollments.filter(
        (enrollment) => enrollment.status.toLowerCase() === "pending"
      ),
    [visibleEnrollments]
  )

  function requestStatusChange(
    enrollment: EnrollmentDisplayRecord,
    nextStatus: string
  ) {
    if (nextStatus === enrollment.status) {
      return
    }

    if (!requiresStatusChangeConfirmation(nextStatus)) {
      void updateStatus(enrollment.enrollmentId, nextStatus)
      return
    }

    setStatusChangeRequest({
      enrollmentId: enrollment.enrollmentId,
      athleteName: enrollment.athleteName,
      programName: enrollment.className,
      nextStatus,
      notifiesParent:
        enrollment.status.toLowerCase() === "pending" && nextStatus === "denied",
      hasSubscription: Boolean(enrollment.stripeSubscriptionId),
    })
  }

  async function confirmStatusChange(request: EnrollmentStatusChangeRequest) {
    if (await updateStatus(request.enrollmentId, request.nextStatus)) {
      setStatusChangeRequest(null)
    }
  }

  async function updateStatus(enrollmentId: string, nextStatus: string) {
    const previousStatus = localStatuses[enrollmentId]
    const rollBack = () =>
      setLocalStatuses((current) => withStatusOverride(current, enrollmentId, previousStatus))
    setBusyId(enrollmentId)
    // Optimistic: the row moves to its new status now and rolls back on error.
    setLocalStatuses((current) => withStatusOverride(current, enrollmentId, nextStatus))

    try {
      const result = await updateEnrollmentAdminStatus({
        enrollmentId,
        status: nextStatus,
      })

      if (!result.ok) {
        rollBack()
        toast({
          title: "Status update failed",
          description: result.message,
          variant: "error",
        })
        return false
      }

      toast({
        title: result.warning
          ? "Enrollment updated with a warning"
          : "Enrollment updated",
        description: result.warning ?? result.message,
        variant: result.warning ? "error" : "success",
      })
      setLocalStatuses((current) => ({
        ...current,
        [enrollmentId]: result.status ?? nextStatus,
      }))
      router.refresh()
      return true
    } catch (error) {
      rollBack()
      toast({
        title: "Status update failed",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
      return false
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
    <EnrollmentStatusConfirmDialog
      request={statusChangeRequest}
      busy={Boolean(statusChangeRequest && busyId === statusChangeRequest.enrollmentId)}
      onCancel={() => setStatusChangeRequest(null)}
      onConfirm={(request) => void confirmStatusChange(request)}
    />
    <Card className="w-full bg-white dark:bg-black">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>Enrollment Management</CardTitle>
          <CreateEnrollmentDialog athletes={athletes} schedules={schedules} />
        </div>
      </CardHeader>
      <CardContent className="overscroll-contain pr-3 [scrollbar-gutter:stable]">
        <div className="space-y-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search enrollments"
                  className="pl-8 sm:w-64"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <SlidersHorizontal className="h-4 w-4" />
                <SmartSelect
                  value={status}
                  onValueChange={(value) =>
                    setStatus(value as (typeof statuses)[number])
                  }
                  options={statuses.map((option) => ({
                    value: option,
                    label: option === "all" ? "All statuses" : option,
                  }))}
                  className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
                />
              </label>
            </div>
          </div>
          <div className="rounded-lg border bg-muted/50">
            <div className="flex flex-col p-3 gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-semibold">Pending Review</h3>
                <p className="text-sm text-muted-foreground">
                  {pendingEnrollments.length
                    ? `${pendingEnrollments.length} enrollment request${
                        pendingEnrollments.length === 1 ? "" : "s"
                      } awaiting a decision`
                    : "No pending enrollments need review."}
                </p>
              </div>
            </div>
            {pendingEnrollments.length ? (
              <div className="mt-4 space-y-3 md:hidden p-2">
                {pendingEnrollments.map((enrollment) => {
                  const isExpanded =
                    expandedPendingEnrollmentId === enrollment.enrollmentId

                  return (
                    <div
                      key={enrollment.enrollmentId}
                      className="rounded-lg border bg-background p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium">
                            {enrollment.athleteName} / {enrollment.className}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            ID #{enrollment.enrollmentId}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            Requested{" "}
                            {formatEnrollmentRequestDateTime(enrollment.createdAt)}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <EnrollmentStatusBadge status={enrollment.status} />
                          <WaitlistBadge enrollment={enrollment} />
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="lg"
                        variant={isExpanded ? "secondary" : "outline"}
                        className="mt-3 h-10 w-full justify-between"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedPendingEnrollmentId((current) =>
                            current === enrollment.enrollmentId
                              ? null
                              : enrollment.enrollmentId
                          )
                        }
                      >
                        {isExpanded ? "Hide Details" : "View Details"}
                        <ChevronDown
                          className={
                            isExpanded
                              ? "rotate-180 transition-transform"
                              : "transition-transform"
                          }
                        />
                      </Button>
                      {isExpanded ? (
                        <div className="mt-3">
                          <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                            <div>
                              <div className="text-xs font-medium text-muted-foreground">
                                Athlete
                              </div>
                              <div>{enrollment.athleteName}</div>
                            </div>
                            <div>
                              <div className="text-xs font-medium text-muted-foreground">
                                Parent
                              </div>
                              <div>{enrollment.parentName}</div>
                              {enrollment.parentPhone ? (
                                <div className="text-xs text-muted-foreground">
                                  {formatPhoneNumber(enrollment.parentPhone)}
                                </div>
                              ) : null}
                            </div>
                            <div>
                              <div className="text-xs font-medium text-muted-foreground">
                                Class
                              </div>
                              <div>{enrollment.className}</div>
                              {enrollment.scheduleLabel ? (
                                <div className="text-xs text-muted-foreground">
                                  {enrollment.scheduleLabel}
                                </div>
                              ) : null}
                              {enrollment.classType ? (
                                <div className="text-xs text-muted-foreground">
                                  {enrollment.classType}
                                </div>
                              ) : null}
                            </div>
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-2">
                            <Button
                              type="button"
                              size="lg"
                              disabled={Boolean(busyId)}
                              onClick={() =>
                                updateStatus(
                                  enrollment.enrollmentId,
                                  "approved"
                                )
                              }
                            >
                              <Check />
                              {busyId === enrollment.enrollmentId
                                ? "Saving"
                                : "Approve"}
                            </Button>
                            <Button
                              type="button"
                              size="lg"
                              variant="destructive"
                              disabled={Boolean(busyId)}
                              onClick={() =>
                                requestStatusChange(enrollment, "denied")
                              }
                            >
                              <X />
                              Deny
                            </Button>
                          </div>
                          <div className="mt-3">
                            <ReassignEnrollmentDialog
                              enrollment={enrollment}
                              schedules={schedules}
                              disabled={Boolean(busyId)}
                              triggerClassName="w-full"
                              triggerSize="lg"
                              onReassigned={() => router.refresh()}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            ) : null}
            {pendingEnrollments.length ? (
              <div className="mt-4 hidden max-h-[16rem] min-h-0 overflow-y-auto rounded-md border bg-background md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Enrollment</TableHead>
                      <TableHead>Requested</TableHead>
                      <TableHead>Athlete</TableHead>
                      <TableHead>Parent</TableHead>
                      <TableHead>Class</TableHead>
                      <TableHead className="text-right">Decision</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendingEnrollments.map((enrollment) => (
                      <TableRow key={enrollment.enrollmentId}>
                        <TableCell className="font-medium">
                          #{enrollment.enrollmentId}
                        </TableCell>
                        <TableCell>
                          {formatEnrollmentRequestDateTime(enrollment.createdAt)}
                        </TableCell>
                        <TableCell>{enrollment.athleteName}</TableCell>
                        <TableCell>
                          <div>{enrollment.parentName}</div>
                          {enrollment.parentPhone ? (
                            <div className="text-xs text-muted-foreground">
                              {formatPhoneNumber(enrollment.parentPhone)}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <div>{enrollment.className}</div>
                          {enrollment.scheduleLabel ? (
                            <div className="text-xs text-muted-foreground">
                              {enrollment.scheduleLabel}
                            </div>
                          ) : null}
                          {enrollment.classType ? (
                            <div className="text-xs text-muted-foreground">
                              {enrollment.classType}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-2">
                            <ReassignEnrollmentDialog
                              enrollment={enrollment}
                              schedules={schedules}
                              disabled={Boolean(busyId)}
                              onReassigned={() => router.refresh()}
                            />
                            <Button
                              type="button"
                              size="sm"
                              disabled={Boolean(busyId)}
                              onClick={() =>
                                updateStatus(
                                  enrollment.enrollmentId,
                                  "approved"
                                )
                              }
                            >
                              <Check />
                              {busyId === enrollment.enrollmentId
                                ? "Saving"
                                : "Approve"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={Boolean(busyId)}
                              onClick={() =>
                                requestStatusChange(enrollment, "denied")
                              }
                            >
                              <X />
                              Deny
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : null}
          </div>
          <div className="max-h-[min(55rem,55svh)] min-h-0 overflow-y-auto space-y-3 md:hidden">
            {filteredEnrollments.length ? (
              filteredEnrollments.map((enrollment) => {
                const isExpanded =
                  expandedEnrollmentId === enrollment.enrollmentId

                return (
                  <div
                    key={enrollment.enrollmentId}
                    className="rounded-lg border p-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium">
                        {enrollment.athleteName} — {enrollment.className}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        Enrollment #{enrollment.enrollmentId}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          Enrollment
                        </span>
                        <EnrollmentStatusBadge status={enrollment.status} />
                        <WaitlistBadge enrollment={enrollment} />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          Payment
                        </span>
                        <EnrollmentStatusBadge
                          status={
                            enrollment.paymentStatus ??
                            enrollment.subscriptionStatus ??
                            "not_started"
                          }
                        />
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="lg"
                      variant={isExpanded ? "secondary" : "outline"}
                      className="mt-3 h-10 w-full justify-between"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedEnrollmentId((current) =>
                          current === enrollment.enrollmentId
                            ? null
                            : enrollment.enrollmentId
                        )
                      }
                    >
                      {isExpanded ? "Hide Details" : "View Details"}
                      <ChevronDown
                        className={
                          isExpanded
                            ? "rotate-180 transition-transform"
                            : "transition-transform"
                        }
                      />
                    </Button>
                    {isExpanded ? (
                      <div className="mt-3">
                        <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                          <div>
                            <div className="text-xs font-medium text-muted-foreground">
                              Requested
                            </div>
                            <div>
                              {formatEnrollmentRequestDateTime(enrollment.createdAt)}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs font-medium text-muted-foreground">
                              Athlete
                            </div>
                            <div>{enrollment.athleteName}</div>
                          </div>
                          <div>
                            <div className="text-xs font-medium text-muted-foreground">
                              Parent
                            </div>
                            <div>{enrollment.parentName}</div>
                            {enrollment.parentPhone ? (
                              <div className="text-xs text-muted-foreground">
                                {formatPhoneNumber(enrollment.parentPhone)}
                              </div>
                            ) : null}
                          </div>
                          <div>
                            <div className="text-xs font-medium text-muted-foreground">
                              Class
                            </div>
                            <div>{enrollment.className}</div>
                            {enrollment.scheduleLabel ? (
                              <div className="text-xs text-muted-foreground">
                                {enrollment.scheduleLabel}
                              </div>
                            ) : null}
                            {enrollment.classType ? (
                              <div className="text-xs text-muted-foreground">
                                {enrollment.classType}
                              </div>
                            ) : null}
                          </div>
                        </div>
                        <label className="mt-3 grid gap-1 text-xs font-medium text-muted-foreground">
                          Update Status
                          <div className="flex items-center gap-2">
                            <SmartSelect
                              value={enrollment.status}
                              disabled={busyId === enrollment.enrollmentId}
                              onValueChange={(value) =>
                                requestStatusChange(enrollment, value)
                              }
                              options={statuses
                                .filter((option) => option !== "all")
                                .map((option) => ({
                                  value: option,
                                  label: option,
                                }))}
                              className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-base"
                            />
                            {busyId === enrollment.enrollmentId ? (
                              <span className="text-xs text-muted-foreground">
                                Saving
                              </span>
                            ) : null}
                          </div>
                        </label>
                        <div className="mt-3">
                          <ReassignEnrollmentDialog
                            enrollment={enrollment}
                            schedules={schedules}
                            disabled={Boolean(busyId)}
                            onReassigned={() => router.refresh()}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                )
              })
            ) : (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No enrollments match the current filters.
              </div>
            )}
          </div>
          <div className="hidden max-h-[min(55rem,55svh)] min-h-0 overflow-y-auto rounded-md border md:block">
            <Table>
              <TableHeader className="sticky top-0 bg-background">
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Athlete</TableHead>
                  <TableHead>Parent</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead>Requested</TableHead>
                  <TableHead className="text-right">Update</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEnrollments.length ? (
                  filteredEnrollments.map((enrollment) => (
                    <TableRow key={enrollment.enrollmentId}>
                      <TableCell className="font-medium">
                        #{enrollment.enrollmentId}
                      </TableCell>
                      <TableCell>{enrollment.athleteName}</TableCell>
                      <TableCell>
                        <div>{enrollment.parentName}</div>
                        {enrollment.parentPhone ? (
                          <div className="text-xs text-muted-foreground">
                            {formatPhoneNumber(enrollment.parentPhone)}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div>{enrollment.className}</div>
                        {enrollment.scheduleLabel ? (
                          <div className="text-xs text-muted-foreground">
                            {enrollment.scheduleLabel}
                          </div>
                        ) : null}
                        {enrollment.classType ? (
                          <div className="text-xs text-muted-foreground">
                            {enrollment.classType}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <EnrollmentStatusBadge status={enrollment.status} />
                          <WaitlistBadge enrollment={enrollment} />
                        </div>
                      </TableCell>
                      <TableCell>
                        {enrollment.paymentStatus ||
                        enrollment.subscriptionStatus ? (
                          <EnrollmentStatusBadge
                            status={
                              enrollment.paymentStatus ??
                              enrollment.subscriptionStatus
                            }
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Not started
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {formatEnrollmentRequestDateTime(enrollment.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <ReassignEnrollmentDialog
                            enrollment={enrollment}
                            schedules={schedules}
                            disabled={Boolean(busyId)}
                            onReassigned={() => router.refresh()}
                          />
                          <SmartSelect
                            value={enrollment.status}
                            disabled={busyId === enrollment.enrollmentId}
                            onValueChange={(value) =>
                              requestStatusChange(enrollment, value)
                            }
                            options={statuses
                              .filter((option) => option !== "all")
                              .map((option) => ({
                                value: option,
                                label: option,
                              }))}
                            className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
                          />
                          {busyId === enrollment.enrollmentId ? (
                            <span className="self-center text-xs text-muted-foreground">
                              Saving
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={8} className="h-24 text-center">
                      No enrollments match the current filters.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </CardContent>
    </Card>
    </>
  )
}
