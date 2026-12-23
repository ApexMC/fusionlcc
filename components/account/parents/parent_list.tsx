"use client"

import { useEffect, useMemo, useState } from "react";
import Link from "next/link"
import { Download, ListFilter, MoreHorizontal, RefreshCw, X } from "lucide-react"

import { deleteAthlete } from "@/app/actions/athletes"
import { columns, type Parent } from "./columns"
import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import { CustomerStatusBadge, LinkedFamilyLink, PaymentStatusBadge, paymentStatusDotClasses } from "@/components/account/parents/payment_status_badge"
import { DataTable } from "./data-table"
import { CustomerListSkeleton } from "./customer_list_skeleton"
import { LoadingRegion } from "@/components/account/skeletons"
import { FamilyQuickActions } from "./family_quick_actions"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SmartSelect } from "@/components/ui/smart-select"
import { useToast } from "@/components/ui/toast"
import { Badge } from "@/components/ui/badge"
import { standingLabels, type AttendanceStanding } from "@/lib/account/attendance"
import {
  CUSTOMER_PAYMENT_FILTERS,
  customerPaymentFilterDetails,
  getAthleteName,
  getBillingDateText,
  getCustomerEnrollments,
  getProgramOptions,
  isPaymentFilterMatch,
  isUnpaidEnrollment,
  matchesProgramFilter,
  type CustomerEnrollment,
  type CustomerPaymentFilter,
} from "@/lib/account/customer-payments"
import { enrollmentPaymentStatusDetails } from "@/lib/account/parent-enrollments"
import { serializeCsv, type CsvRow } from "@/lib/account/reporting"
import { getDateKey, getDateKeyInTimeZone, parseDateKeyParts } from "@/lib/date_keys"
import { cn } from "@/lib/utils"

type CustomerAttendanceProps = {
  attendanceSummaries?: Record<string, {
    standing: AttendanceStanding; incomplete: number; policyApplies: boolean
    cheer: { excused: number; unexcused: number }; gymnastics: { excused: number; unexcused: number }
  }>
  attendanceSeason?: string
  attendanceSeasonId?: string
  attendanceUnavailable?: boolean
}

type CustomerFilters = {
  payment: CustomerPaymentFilter
  program: string
}

// Compare calendar dates directly. Parsing "YYYY-MM-DD" with `new Date()`
// yields UTC midnight, which is the previous day in US time zones and made
// athletes appear a year younger on their birthday.
function getAge(dob: string | null | undefined) {
  const birthDate = parseDateKeyParts(getDateKey(dob))
  const today = parseDateKeyParts(getDateKeyInTimeZone())

  if (!birthDate || !today) {
    return "Unknown"
  }

  let age = today.year - birthDate.year

  if (
    today.month < birthDate.month ||
    (today.month === birthDate.month && today.day < birthDate.day)
  ) {
    age -= 1
  }

  return age >= 0 ? String(age) : "Unknown"
}

function getFamilyName(parent: Parent) {
  return [parent.first_name, parent.last_name].filter(Boolean).join(" ") || `Family #${parent.parent_id}`
}

function getCustomerAccountSearchText(parent: Parent) {
  return [
    parent.parent_id,
    parent.user_id,
    parent.first_name,
    parent.last_name,
    parent.email,
    parent.phone,
    parent.address,
    parent.city,
    parent.state,
    parent.zip_code,
    parent.balance,
    parent.stripe_customer_id,
    parent.payment ? enrollmentPaymentStatusDetails[parent.payment.status].label : null,
    ...(parent.athletes ?? []).flatMap((athlete) => [
      athlete.athleteId,
      athlete.firstName,
      athlete.lastName,
      athlete.dob,
      athlete.shirtSize,
    ]),
    ...getCustomerEnrollments(parent.athletes).flatMap((enrollment) => [
      enrollment.enrollmentId,
      enrollment.programName,
      enrollment.scheduleLabel,
      enrollment.status,
      // Keep the raw code so older links such as `?q=ready to pay` still work.
      enrollment.paymentStatus,
      enrollmentPaymentStatusDetails[enrollment.paymentStatus].label,
    ]),
  ]
    .filter((value) => value !== null && value !== undefined && value !== "")
    .join(" ")
}

function isFilterActive(filters: CustomerFilters) {
  return filters.payment !== "all" || filters.program !== "all"
}

/** Whether an enrollment is one of the reasons its family is in the filtered list. */
function isHighlightedEnrollment(enrollment: CustomerEnrollment, filters: CustomerFilters) {
  if (!matchesProgramFilter(enrollment, filters.program)) return false
  return ["all", "paid_up"].includes(filters.payment) || isPaymentFilterMatch(enrollment, filters.payment)
}

function syncFiltersToUrl(filters: CustomerFilters, search: string) {
  const params = new URLSearchParams(window.location.search)
  const values = { payment: filters.payment, program: filters.program, q: search.trim() }
  for (const [key, value] of Object.entries(values)) {
    if (value && value !== "all") params.set(key, value)
    else params.delete(key)
  }
  const query = params.toString()
  window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`)
}

function downloadCsv(filename: string, rows: CsvRow[]) {
  const url = URL.createObjectURL(
    new Blob(["﻿", serializeCsv(rows)], { type: "text/csv;charset=utf-8" })
  )
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function buildPaymentExportRows(parents: Parent[], filters: CustomerFilters): CsvRow[] {
  return parents.flatMap<CsvRow>((parent) => {
    const family = {
      Family: getFamilyName(parent),
      Email: parent.email ?? "",
      Phone: parent.phone ?? "",
      "Family payment status": !parent.payment
        ? ""
        : parent.linkedFamily && parent.payment.status === "no_enrollments"
          ? `Authorized account (family: ${parent.linkedFamily.name})`
          : enrollmentPaymentStatusDetails[parent.payment.status].label,
    }
    const enrollments = (parent.payment?.enrollments ?? [])
      .filter((enrollment) => isHighlightedEnrollment(enrollment, filters))

    if (!enrollments.length) {
      return [family]
    }

    return enrollments.map((enrollment) => ({
      ...family,
      Athlete: enrollment.athleteName,
      "Program type": enrollment.kind === "cheer" ? "Cheer" : "Class",
      Program: enrollment.programName,
      Schedule: enrollment.scheduleLabel ?? "",
      "Enrollment status": enrollment.status,
      "Payment status": enrollmentPaymentStatusDetails[enrollment.paymentStatus].label,
      "Billing date": getBillingDateText(enrollment) ?? "",
      "Stripe subscription status": enrollment.subscriptionStatus ?? "",
    }))
  })
}

const summaryFilters = [
  "attention",
  "payment_failed",
  "ready_to_pay",
  "not_started",
  "pending",
  "paid_up",
] as const satisfies readonly CustomerPaymentFilter[]

const summaryDotClasses: Record<(typeof summaryFilters)[number], string> = {
  attention: "bg-destructive",
  payment_failed: paymentStatusDotClasses.payment_failed,
  ready_to_pay: paymentStatusDotClasses.ready_to_pay,
  not_started: paymentStatusDotClasses.not_started,
  pending: paymentStatusDotClasses.pending,
  paid_up: paymentStatusDotClasses.paid,
}

function PaymentSummary({
  counts,
  active,
  onSelect,
}: {
  counts: Record<CustomerPaymentFilter, { families: number; enrollments: number }>
  active: CustomerPaymentFilter
  onSelect: (filter: CustomerPaymentFilter) => void
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {summaryFilters.map((filter) => {
        const details = customerPaymentFilterDetails[filter]
        const { families, enrollments } = counts[filter]
        const isActive = active === filter

        return (
          <button
            key={filter}
            type="button"
            aria-pressed={isActive}
            title={details.description}
            onClick={() => onSelect(isActive ? "all" : filter)}
            className={cn(
              "rounded-lg border bg-background p-3 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              isActive && "border-primary bg-muted ring-1 ring-primary",
              filter === "attention" && families > 0 && !isActive && "border-destructive/40"
            )}
          >
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span aria-hidden="true" className={cn("size-2 rounded-full", summaryDotClasses[filter])} />
              {details.label}
            </span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums">
              {families.toLocaleString()}
            </span>
            <span className="block text-xs text-muted-foreground">
              {families === 1 ? "family" : "families"}
              {filter !== "paid_up" ? ` · ${enrollments.toLocaleString()} ${enrollments === 1 ? "enrollment" : "enrollments"}` : ""}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function ParentEnrollmentDetails({
  enrollment,
  highlighted,
  dimmed,
}: {
  enrollment: CustomerEnrollment
  highlighted: boolean
  dimmed: boolean
}) {
  const billingDate = getBillingDateText(enrollment)

  return (
    <div
      className={cn(
        "rounded-lg border px-3 py-2 text-xs",
        highlighted && isUnpaidEnrollment(enrollment) && "border-destructive/40 bg-destructive/5",
        dimmed && "opacity-60"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{enrollment.programName}</div>
          {enrollment.scheduleLabel ? (
            <div className="mt-0.5 text-muted-foreground">{enrollment.scheduleLabel}</div>
          ) : null}
        </div>
        <PaymentStatusBadge status={enrollment.paymentStatus} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
        <span>Enrollment:</span>
        <EnrollmentStatusBadge status={enrollment.status} />
        {billingDate ? <span>· {billingDate}</span> : null}
        {enrollment.paymentStatus === "payment_failed" && enrollment.subscriptionStatus ? (
          <span>· Stripe: {enrollment.subscriptionStatus.replace(/_/g, " ")}</span>
        ) : null}
      </div>
    </div>
  )
}

function ParentAthleteActions({
  athlete,
  onDeleted,
}: {
  athlete: NonNullable<Parent["athletes"]>[number]
  onDeleted: (athleteId: string) => void
}) {
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { toast } = useToast()
  const athleteName = getAthleteName(athlete.firstName, athlete.lastName)

  async function submitDelete() {
    setLoading(true)
    setError(null)

    try {
      const result = await deleteAthlete(athlete.athleteId)

      if (!result.ok) {
        setError(result.message)
        toast({
          title: "Athlete delete failed",
          description: result.message,
          variant: "error",
        })
        return
      }

      toast({
        title: "Athlete deleted",
        description: result.message,
        variant: "success",
      })
      setDeleteOpen(false)
      onDeleted(athlete.athleteId)
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "Please try again."
      setError(message)
      toast({
        title: "Athlete delete failed",
        description: message,
        variant: "error",
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon">
            <span className="sr-only">Open athlete actions</span>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Actions</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setDeleteOpen(true)}
          >
            Delete athlete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open && !loading) {
            setDeleteOpen(false)
            setError(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Athlete</DialogTitle>
            <DialogDescription>
              Delete {athleteName} from this customer account. Any Stripe
              billing for them must be canceled first, and existing enrollment
              links may prevent deletion.
            </DialogDescription>
          </DialogHeader>
          {error ? <div className="text-sm text-red-600">{error}</div> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              onClick={() => {
                setDeleteOpen(false)
                setError(null)
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={loading}
              onClick={submitDelete}
            >
              {loading ? "Deleting" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function EnrollmentGroup({
  title,
  emptyText,
  enrollments,
  filters,
}: {
  title: string
  emptyText: string
  enrollments: CustomerEnrollment[]
  filters: CustomerFilters
}) {
  const filtered = isFilterActive(filters)

  return (
    <div className="space-y-2">
      <h4 className="text-sm font-medium">{title}</h4>
      {enrollments.length ? (
        enrollments.map((enrollment) => {
          const highlighted = filtered && isHighlightedEnrollment(enrollment, filters)
          return (
            <ParentEnrollmentDetails
              key={enrollment.key}
              enrollment={enrollment}
              highlighted={highlighted}
              dimmed={filtered && !highlighted}
            />
          )
        })
      ) : (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      )}
    </div>
  )
}

function ParentAthleteDetails({
  parent,
  filters,
  onAthleteDeleted,
  attendanceSummaries,
  attendanceSeason,
  attendanceSeasonId,
  attendanceUnavailable,
}: {
  parent: Parent
  filters: CustomerFilters
  onAthleteDeleted: (parentId: string, athleteId: string) => void
} & CustomerAttendanceProps) {
  const athletes = parent.athletes ?? []

  if (!athletes.length) {
    return (
      <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        {parent.linkedFamily ? (
          <>
            {getFamilyName(parent)} is an authorized account. Athletes, enrollments, and billing are on the
            family page for <LinkedFamilyLink linkedFamily={parent.linkedFamily} />.
          </>
        ) : "No athletes are attached to this parent account."}
      </div>
    )
  }

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {athletes.map((athlete) => {
        const enrollments = getCustomerEnrollments([athlete])

        return (
          <div
            key={athlete.athleteId}
            className="rounded-lg border bg-background p-4"
          >
            <div className="flex flex-row gap-1 sm:flex-row sm:items-start justify-between">
              <div>
                <div className="font-semibold">
                  {getAthleteName(athlete.firstName, athlete.lastName)}
                </div>
                <div className="text-xs text-muted-foreground">
                  Age {getAge(athlete.dob)}
                  {" / "}
                  Shirt {athlete.shirtSize || "Unknown"}
                </div>
              </div>
              <ParentAthleteActions
                athlete={athlete}
                onDeleted={(athleteId) =>
                  onAthleteDeleted(String(parent.parent_id), athleteId)
                }
              />
            </div>
            <div className="mt-3 space-y-3">
              <EnrollmentGroup
                title="Class enrollments"
                emptyText="No current class enrollments"
                enrollments={enrollments.filter((enrollment) => enrollment.kind === "class")}
                filters={filters}
              />
              <EnrollmentGroup
                title="Cheer enrollments"
                emptyText="No current cheer enrollments"
                enrollments={enrollments.filter((enrollment) => enrollment.kind === "cheer")}
                filters={filters}
              />
            </div>
            <div className="mt-3 rounded-lg border p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-medium">Attendance{attendanceSeason ? ` · ${attendanceSeason}` : ""}</h4>
                <Link className="font-medium underline" href={`/account/admin/athletes?athlete=${encodeURIComponent(athlete.athleteId)}${attendanceSeasonId ? `&season=${encodeURIComponent(attendanceSeasonId)}` : ""}`}>View attendance</Link>
              </div>
              {attendanceUnavailable ? <p className="mt-2 text-muted-foreground">Attendance setup is incomplete.</p> : attendanceSummaries?.[athlete.athleteId] ? (() => {
                const summary = attendanceSummaries[athlete.athleteId]
                return <div className="mt-2 space-y-2">
                  <Badge variant={["at-limit", "approaching"].includes(summary.standing) ? "warning" : summary.standing === "over-limit" ? "destructive" : "outline"}>{standingLabels[summary.standing]}</Badge>
                  <p>Cheer: {summary.cheer.excused}{summary.policyApplies ? "/4" : ""} excused · {summary.cheer.unexcused}{summary.policyApplies ? "/2" : ""} unexcused</p>
                  <p>Gymnastics: {summary.gymnastics.excused}{summary.policyApplies ? "/4" : ""} excused · {summary.gymnastics.unexcused}{summary.policyApplies ? "/2" : ""} unexcused</p>
                  {summary.incomplete ? <p className="text-amber-700 dark:text-amber-300">{summary.incomplete} missing attendance marks</p> : null}
                </div>
              })() : <p className="mt-2 text-muted-foreground">Set up a season to view attendance allowances.</p>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

type CustomerPage = {
  parents: Parent[]
  total: number
  matched: number
  page: number
  pageSize: number
  pageCount: number
  program: string
  programOptions: ReturnType<typeof getProgramOptions>
  summaryCounts: Record<CustomerPaymentFilter, { families: number; enrollments: number }>
}

const emptySummaryCounts = Object.fromEntries(
  CUSTOMER_PAYMENT_FILTERS.map((filter) => [filter, { families: 0, enrollments: 0 }])
) as CustomerPage["summaryCounts"]

const customerPageSize = 25

function buildCustomerQuery(filters: CustomerFilters, search: string, page: number, exportAll = false) {
  const params = new URLSearchParams({
    payment: filters.payment,
    program: filters.program,
    page: String(page),
    pageSize: String(customerPageSize),
  })
  if (search.trim()) params.set("q", search.trim())
  if (exportAll) params.set("export", "1")
  return `/api/parents?${params.toString()}`
}

async function readCustomerPage(url: string, signal?: AbortSignal): Promise<CustomerPage> {
  const response = await fetch(url, { cache: "no-store", signal })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(
      typeof body?.error === "string"
        ? body.error
        : `Customer accounts could not be loaded (${response.status}).`
    )
  }

  return body as CustomerPage
}

function useDebouncedValue<T>(value: T, delay: number) {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])

  return debounced
}

function CustomerPager({
  page,
  pageCount,
  loading,
  onPageChange,
}: {
  page: number
  pageCount: number
  loading: boolean
  onPageChange: (page: number) => void
}) {
  if (pageCount <= 1) return null

  return (
    <nav aria-label="Customer pages" className="flex items-center justify-end gap-2 pt-3 text-sm">
      <Button type="button" variant="outline" size="sm" disabled={loading || page <= 1} onClick={() => onPageChange(page - 1)}>
        Previous
      </Button>
      <span className="tabular-nums text-muted-foreground">
        Page {page} of {pageCount}
      </span>
      <Button type="button" variant="outline" size="sm" disabled={loading || page >= pageCount} onClick={() => onPageChange(page + 1)}>
        Next
      </Button>
    </nav>
  )
}

export default function ParentList({
  initialSearch,
  initialPaymentFilter = "all",
  initialProgramFilter = "all",
  ...attendanceProps
}: CustomerAttendanceProps & {
  initialSearch?: string
  initialPaymentFilter?: CustomerPaymentFilter
  initialProgramFilter?: string
}) {
  const [data, setData] = useState<CustomerPage | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(initialSearch ?? "");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [filters, setFilters] = useState<CustomerFilters>({
    payment: initialPaymentFilter,
    program: initialProgramFilter,
  });
  const { toast } = useToast()
  const requestUrl = buildCustomerQuery(filters, debouncedSearch, page)
  const requestKey = `${requestUrl}#${reloadKey}`
  // The request whose answer (data or error) is on screen. Anything newer,
  // including a search still being typed, means the rows are about to change.
  const [settledKey, setSettledKey] = useState<string | null>(null)
  const loading = settledKey !== requestKey || search.trim() !== debouncedSearch.trim()

  function removeAthlete(parentId: string, athleteId: string) {
    setData((current) => current && {
      ...current,
      parents: current.parents.map((parent) =>
        String(parent.parent_id) === parentId
          ? {
              ...parent,
              athletes: (parent.athletes ?? []).filter(
                (athlete) => athlete.athleteId !== athleteId
              ),
            }
          : parent
      ),
    })
  }

  useEffect(() => {
    const controller = new AbortController()

    readCustomerPage(requestUrl, controller.signal)
      .then((next) => {
        setData(next)
        setError(null)
        if (next.page !== page) setPage(next.page)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!controller.signal.aborted) setSettledKey(requestKey)
      })

    return () => controller.abort()
  }, [requestUrl, requestKey, page]);

  const program = data?.program ?? filters.program
  const activeFilters = useMemo(() => ({ ...filters, program }), [filters, program])
  const summaryCounts = data?.summaryCounts ?? emptySummaryCounts
  const programOptions = data?.programOptions ?? [{ value: "all", label: "All programs" }]

  const paymentOptions = CUSTOMER_PAYMENT_FILTERS
    .filter((filter) => program === "all" || filter !== "no_enrollments")
    .map((filter) => ({
      value: filter,
      label: filter === "all"
        ? "All payment statuses"
        : `${customerPaymentFilterDetails[filter].label} (${summaryCounts[filter].families})`,
    }))

  function updateFilters(next: Partial<CustomerFilters>) {
    const merged = { ...activeFilters, ...next }
    // "No enrollments" cannot be combined with a program.
    if (merged.program !== "all" && merged.payment === "no_enrollments") {
      merged.payment = "all"
    }
    setPage(1)
    setFilters(merged)
    syncFiltersToUrl(merged, search)
  }

  function updateSearch(value: string) {
    setSearch(value)
    setPage(1)
    syncFiltersToUrl(activeFilters, value)
  }

  async function exportCsv() {
    setExporting(true)
    try {
      const everything = await readCustomerPage(buildCustomerQuery(activeFilters, search, 1, true))
      downloadCsv(
        `customer-payments-${getDateKeyInTimeZone()}.csv`,
        buildPaymentExportRows(everything.parents, activeFilters)
      )
    } catch (err) {
      toast({
        title: "Export failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setExporting(false)
    }
  }

  if (loading && !data) {
    return (
      <LoadingRegion label="Loading customer accounts…" className="w-full">
        <CustomerListSkeleton />
      </LoadingRegion>
    )
  }

  if (error && !data) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-destructive/40 p-6 text-sm" role="alert">
        <p className="text-destructive">{error}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setReloadKey((key) => key + 1)}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full" aria-busy={loading}>
      {error ? (
        <p role="alert" className="mb-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DataTable
        title="Customer Accounts"
        columns={columns}
        data={data?.parents ?? []}
        totalCount={data?.total ?? 0}
        matchedCount={data?.matched ?? 0}
        manualFiltering
        loading={loading}
        countNoun="families"
        getRowId={(parent) => String(parent.parent_id)}
        getSearchText={getCustomerAccountSearchText}
        initialSearch={initialSearch}
        onSearchChange={updateSearch}
        searchPlaceholder="Search families, athletes, programs..."
        summary={
          <PaymentSummary
            counts={summaryCounts}
            active={filters.payment}
            onSelect={(payment) => updateFilters({ payment })}
          />
        }
        footer={
          <CustomerPager
            page={data?.page ?? 1}
            pageCount={data?.pageCount ?? 1}
            loading={loading}
            onPageChange={setPage}
          />
        }
        toolbar={
          <>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <ListFilter className="size-4 shrink-0" aria-hidden="true" />
              <span className="sr-only">Payment status</span>
              <SmartSelect
                aria-label="Payment status"
                value={filters.payment}
                onValueChange={(value) => updateFilters({ payment: value as CustomerPaymentFilter })}
                options={paymentOptions}
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm text-foreground"
              />
            </label>
            <SmartSelect
              aria-label="Program"
              value={program}
              onValueChange={(value) => updateFilters({ program: value })}
              options={programOptions}
              searchPlaceholder="Search programs..."
              emptyMessage="No program found."
              className="h-8 rounded-lg border border-input bg-background px-2 text-sm sm:w-56"
            />
            {isFilterActive(activeFilters) ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => updateFilters({ payment: "all", program: "all" })}
              >
                <X className="size-4" aria-hidden="true" />
                Clear filters
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void exportCsv()}
              disabled={!data?.matched || exporting}
            >
              <Download className="size-4" aria-hidden="true" />
              {exporting ? "Exporting" : "Export CSV"}
            </Button>
          </>
        }
        emptyState={
          isFilterActive(activeFilters) ? (
            <span>
              No families match these filters.{" "}
              <button
                type="button"
                className="font-medium underline underline-offset-4"
                onClick={() => updateFilters({ payment: "all", program: "all" })}
              >
                Clear filters
              </button>
            </span>
          ) : search.trim() ? (
            <span>
              No families match &ldquo;{search.trim()}&rdquo;. Try a parent, athlete or program name.
            </span>
          ) : (
            <span>
              No customer accounts yet. Use the + button above to add the first family.
            </span>
          )
        }
        renderMobileBadge={(parent) =>
          parent.payment ? <CustomerStatusBadge status={parent.payment.status} linkedFamily={parent.linkedFamily} /> : null
        }
        renderExpandedRow={(parent) => (
          <div className="space-y-3">
            <FamilyQuickActions parent={parent} />
            <ParentAthleteDetails
              parent={parent}
              filters={activeFilters}
              onAthleteDeleted={removeAthlete}
              {...attendanceProps}
            />
          </div>
        )}
      />
    </div>
  );
}
