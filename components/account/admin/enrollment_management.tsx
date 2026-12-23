"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import { updateEnrollmentAdminStatus } from "@/app/actions/enrollments"
import { EnrollmentStatusConfirmDialog } from "@/components/account/admin/enrollment_status_confirm_dialog"
import { CreateEnrollmentDialog } from "@/components/account/admin/enrollments/create_enrollment_dialog"
import { EnrollmentList } from "@/components/account/admin/enrollments/enrollment_list"
import { toClassEnrollmentRow } from "@/components/account/admin/enrollments/enrollment_rows"
import { ReassignEnrollmentDialog } from "@/components/account/admin/enrollments/reassign_enrollment_dialog"
import { useEnrollmentStatus } from "@/components/account/admin/enrollments/use_enrollment_status"
import type {
  AdminEnrollmentAthleteOption,
  ClassScheduleDisplayRecord,
  EnrollmentDisplayRecord,
} from "@/lib/account/types"

export function EnrollmentManagement({
  enrollments,
  athletes,
  schedules,
  waivedAthleteIds,
  today,
  query,
  onQueryChange,
}: {
  enrollments: EnrollmentDisplayRecord[]
  athletes: AdminEnrollmentAthleteOption[]
  schedules: ClassScheduleDisplayRecord[]
  /** Athletes on a cheer team, whose class tuition is covered. */
  waivedAthleteIds: ReadonlySet<string>
  today: string
  query: string
  onQueryChange: (query: string) => void
}) {
  const router = useRouter()
  const { overrides, busyId, changeStatus, confirmation } = useEnrollmentStatus({
    update: updateEnrollmentAdminStatus,
    updatedTitle: "Enrollment updated",
    notifiesParentOnDenial: true,
  })
  const [reassigning, setReassigning] = React.useState<EnrollmentDisplayRecord | null>(null)
  const [reassignOpen, setReassignOpen] = React.useState(false)

  const rows = React.useMemo(() => {
    const parentIdByAthlete = new Map(
      athletes.map((athlete) => [athlete.athleteId, athlete.parentId])
    )

    return enrollments.map((enrollment) =>
      toClassEnrollmentRow(
        { ...enrollment, status: overrides[enrollment.enrollmentId] ?? enrollment.status },
        {
          parentId: parentIdByAthlete.get(enrollment.athleteId ?? "") ?? null,
          waived: waivedAthleteIds.has(enrollment.athleteId ?? ""),
        }
      )
    )
  }, [athletes, enrollments, overrides, waivedAthleteIds])

  return (
    <>
      <EnrollmentStatusConfirmDialog kind="class" {...confirmation} />
      {reassigning ? (
        <ReassignEnrollmentDialog
          enrollment={reassigning}
          schedules={schedules}
          open={reassignOpen}
          onOpenChange={setReassignOpen}
          onReassigned={() => router.refresh()}
        />
      ) : null}
      <EnrollmentList
        kind="class"
        rows={rows}
        today={today}
        query={query}
        onQueryChange={onQueryChange}
        addAction={<CreateEnrollmentDialog athletes={athletes} schedules={schedules} />}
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
