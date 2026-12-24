"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import { updateCheerEnrollmentAdminStatus } from "@/app/actions/cheer-enrollments"
import { EnrollmentStatusConfirmDialog } from "@/components/account/admin/enrollment_status_confirm_dialog"
import { CreateCheerEnrollmentDialog } from "@/components/account/admin/enrollments/create_cheer_enrollment_dialog"
import { EnrollmentList } from "@/components/account/admin/enrollments/enrollment_list"
import { toCheerEnrollmentRow } from "@/components/account/admin/enrollments/enrollment_rows"
import { ReassignCheerEnrollmentDialog } from "@/components/account/admin/enrollments/reassign_cheer_enrollment_dialog"
import { useEnrollmentStatus } from "@/components/account/admin/enrollments/use_enrollment_status"
import type {
  AdminEnrollmentAthleteOption,
  CheerBillingRecord,
  CheerEnrollmentDisplayRecord,
} from "@/lib/account/types"

export function CheerEnrollmentManagement({
  enrollments,
  athletes,
  teams,
  billedClassAthleteIds,
  today,
  query,
  onQueryChange,
}: {
  enrollments: CheerEnrollmentDisplayRecord[]
  athletes: AdminEnrollmentAthleteOption[]
  teams: CheerBillingRecord[]
  /** Athletes with a class subscription, which an active cheer enrollment ends. */
  billedClassAthleteIds: ReadonlySet<string>
  today: string
  query: string
  onQueryChange: (query: string) => void
}) {
  const router = useRouter()
  const { overrides, busyId, changeStatus, confirmation } = useEnrollmentStatus({
    update: updateCheerEnrollmentAdminStatus,
    updatedTitle: "Cheer enrollment updated",
    // Cheer decisions only email families on approval.
    notifiesParentOnDenial: false,
    endsClassBilling: (row) => billedClassAthleteIds.has(row.athleteId ?? ""),
  })
  const [reassigning, setReassigning] = React.useState<CheerEnrollmentDisplayRecord | null>(null)
  const [reassignOpen, setReassignOpen] = React.useState(false)

  const rows = React.useMemo(
    () =>
      enrollments.map((enrollment) =>
        toCheerEnrollmentRow({
          ...enrollment,
          status: overrides[enrollment.enrollmentId] ?? enrollment.status,
        })
      ),
    [enrollments, overrides]
  )

  return (
    <>
      <EnrollmentStatusConfirmDialog kind="cheer" {...confirmation} />
      {reassigning ? (
        <ReassignCheerEnrollmentDialog
          enrollment={reassigning}
          teams={teams}
          open={reassignOpen}
          onOpenChange={setReassignOpen}
          onReassigned={() => router.refresh()}
        />
      ) : null}
      <EnrollmentList
        kind="cheer"
        rows={rows}
        today={today}
        query={query}
        onQueryChange={onQueryChange}
        addAction={<CreateCheerEnrollmentDialog athletes={athletes} teams={teams} />}
        busyId={busyId}
        onStatusChange={changeStatus}
        onReassign={(row) => {
          setReassigning(
            enrollments.find((enrollment) => enrollment.enrollmentId === row.enrollmentId) ?? null
          )
          setReassignOpen(true)
        }}
      />
    </>
  )
}
