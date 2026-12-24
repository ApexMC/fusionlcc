"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import {
  requiresStatusChangeConfirmation,
  type EnrollmentStatusChangeRequest,
} from "@/components/account/admin/enrollment_status_confirm_dialog"
import { useToast } from "@/components/ui/toast"
import { withStatusOverride } from "@/lib/account/optimistic"

import type { EnrollmentRow } from "./enrollment_rows"

type StatusUpdateResult = {
  ok: boolean
  message: string
  warning?: string
  /** The status the server settled on, when it differs from the one asked for. */
  status?: string
}

/**
 * Status changes for a list of enrollments: optimistic, one at a time, and
 * confirmed first when they close an enrollment.
 */
export function useEnrollmentStatus({
  update,
  updatedTitle,
  notifiesParentOnDenial,
  endsClassBilling,
}: {
  update: (input: { enrollmentId: string; status: string }) => Promise<StatusUpdateResult>
  updatedTitle: string
  /** Denying a pending request emails the family. */
  notifiesParentOnDenial: boolean
  /** Making this enrollment active cancels the athlete's class subscriptions. */
  endsClassBilling?: (row: EnrollmentRow) => boolean
}) {
  const [overrides, setOverrides] = React.useState<Record<string, string>>({})
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [request, setRequest] = React.useState<EnrollmentStatusChangeRequest | null>(null)
  const router = useRouter()
  const { toast } = useToast()

  async function save(enrollmentId: string, nextStatus: string) {
    const previousStatus = overrides[enrollmentId]
    const rollBack = () =>
      setOverrides((current) => withStatusOverride(current, enrollmentId, previousStatus))
    setBusyId(enrollmentId)
    // Optimistic: the row moves to its new status now and rolls back on error.
    setOverrides((current) => withStatusOverride(current, enrollmentId, nextStatus))

    try {
      const result = await update({ enrollmentId, status: nextStatus })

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
        title: result.warning ? `${updatedTitle} with a warning` : updatedTitle,
        description: result.warning ?? result.message,
        variant: result.warning ? "error" : "success",
      })
      setOverrides((current) =>
        withStatusOverride(current, enrollmentId, result.status ?? nextStatus)
      )
      router.refresh()
      return true
    } catch (error) {
      rollBack()
      toast({
        title: "Status update failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
      return false
    } finally {
      setBusyId(null)
    }
  }

  function changeStatus(row: EnrollmentRow, nextStatus: string) {
    if (nextStatus === row.status) return

    const cancelsClassBilling = nextStatus === "active" && Boolean(endsClassBilling?.(row))

    if (!requiresStatusChangeConfirmation(nextStatus) && !cancelsClassBilling) {
      void save(row.enrollmentId, nextStatus)
      return
    }

    setRequest({
      enrollmentId: row.enrollmentId,
      athleteName: row.athleteName,
      programName: row.programName,
      nextStatus,
      notifiesParent:
        notifiesParentOnDenial && row.status === "pending" && nextStatus === "denied",
      hasSubscription: row.hasSubscription,
      cancelsClassBilling,
    })
  }

  return {
    overrides,
    busyId,
    changeStatus,
    /** Props for `EnrollmentStatusConfirmDialog`. */
    confirmation: {
      request,
      busy: Boolean(request && busyId === request.enrollmentId),
      onCancel: () => setRequest(null),
      onConfirm: async (confirmed: EnrollmentStatusChangeRequest) => {
        if (await save(confirmed.enrollmentId, confirmed.nextStatus)) setRequest(null)
      },
    },
  }
}
