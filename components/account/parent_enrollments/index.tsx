"use client"

import * as React from "react"
import { AlertTriangle } from "lucide-react"
import { useRouter } from "next/navigation"

import {
  cancelEnrollmentRequest,
  selectEnrollmentScheduleSlot,
} from "@/app/actions/enrollments"
import { CheerContractDialog } from "@/components/account/cheer_contract_dialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useToast } from "@/components/ui/toast"
import { isClassPaymentWaived, isClassPaymentWaiverCheerEnrollment } from "@/lib/account/parent-enrollments"
import type {
  CheerEnrollmentDisplayRecord,
  ClassOption,
  EnrollmentDisplayRecord,
  ParentAthleteEnrollment,
} from "@/lib/account/types"
import type { FamilyContract } from "@/lib/cheer/contracts"

import { CheerEnrollmentItem } from "./cheer_enrollment_item"
import { ClassEnrollmentItem } from "./class_enrollment_item"
import {
  CancelRequestDialog,
  CheerEnrollmentDetailsDialog,
  ClassEnrollmentDetailsDialog,
} from "./enrollment_dialogs"
import {
  getDefaultScheduleSelection,
  getScheduleOptions,
  isActiveSubscription,
  requestCheckoutUrl,
} from "./helpers"

export function ParentEnrollments({
  athletes,
  classOptions,
  contract,
  reviewContractFor,
  canPay = true,
  canManage = true,
}: {
  athletes: ParentAthleteEnrollment[]
  classOptions: ClassOption[]
  /** Null when no cheer enrollment needs it, or it could not be loaded. */
  contract: FamilyContract | null
  /** Opens this cheer enrollment's unsigned contract when the page loads. */
  reviewContractFor?: string
  /** False for view-only authorized accounts. */
  canPay?: boolean
  /** False for authorized accounts without full access. */
  canManage?: boolean
}) {
  const [busyKey, setBusyKey] = React.useState<string | null>(null)
  const [selectedEnrollment, setSelectedEnrollment] =
    React.useState<EnrollmentDisplayRecord | null>(null)
  const [selectedCheerEnrollment, setSelectedCheerEnrollment] =
    React.useState<CheerEnrollmentDisplayRecord | null>(null)
  const [selectedContractEnrollment, setSelectedContractEnrollment] =
    React.useState<CheerEnrollmentDisplayRecord | null>(() =>
      (canManage && reviewContractFor
        ? athletes.flatMap((athlete) => athlete.cheerEnrollments).find((enrollment) =>
            enrollment.enrollmentId === reviewContractFor &&
            !enrollment.contractSigned &&
            ["approved", "active"].includes(enrollment.status))
        : null) ?? null
    )
  // Enrollments signed on this page, with the contract version that was signed.
  const [signedContractVersions, setSignedContractVersions] =
    React.useState<Record<string, string | null>>({})
  const [scheduleSelections, setScheduleSelections] = React.useState<Record<string, string>>({})
  const [resolvedSelectionIds, setResolvedSelectionIds] = React.useState<Record<string, boolean>>({})
  const [cancelTarget, setCancelTarget] = React.useState<EnrollmentDisplayRecord | null>(null)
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
  const isContractSigned = (enrollment: CheerEnrollmentDisplayRecord) =>
    enrollment.contractSigned ||
    (contract !== null &&
      signedContractVersions[enrollment.enrollmentId] === contract.current.versionId)
  const contractEnrollment = selectedContractEnrollment
    ? { ...selectedContractEnrollment, contractSigned: isContractSigned(selectedContractEnrollment) }
    : null

  function showError(title: string, error: unknown) {
    toast({
      title,
      description: error instanceof Error ? error.message : "Please try again.",
      variant: "error",
    })
  }

  async function startCheckout(path: string, key: string) {
    setBusyKey(key)

    try {
      window.location.assign(await requestCheckoutUrl(path))
    } catch (error) {
      showError("Unable to start payment", error)
      setBusyKey(null)
    }
  }

  async function cancelRequest(enrollment: EnrollmentDisplayRecord) {
    setBusyKey(`cancel-${enrollment.enrollmentId}`)

    try {
      const result = await cancelEnrollmentRequest(enrollment.enrollmentId)
      setCancelTarget(null)

      if (!result.ok) {
        toast({ title: "Cancel failed", description: result.message, variant: "error" })
      } else {
        toast({ title: "Request canceled", description: result.message, variant: "success" })
      }
      router.refresh()
    } catch (error) {
      showError("Cancel failed", error)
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
        toast({ title: "Schedule update failed", description: result.message, variant: "error" })
        return
      }

      setResolvedSelectionIds((current) => ({ ...current, [enrollment.enrollmentId]: true }))
      toast({ title: "Schedule updated", description: result.message, variant: "success" })
      window.dispatchEvent(new Event("account-enrollment-selection-updated"))
      router.refresh()
    } catch (error) {
      showError("Schedule update failed", error)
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
        {athletes.map((athlete) => {
          const hasCheerEnrollment = athlete.cheerEnrollments.some(isClassPaymentWaiverCheerEnrollment)

          return (
            <Card key={athlete.athleteId} className="bg-white dark:bg-black">
              <CardHeader>
                <CardTitle>{athlete.athleteName}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <section className="space-y-3" aria-labelledby={`${athlete.athleteId}-classes-heading`}>
                  <h3
                    id={`${athlete.athleteId}-classes-heading`}
                    className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                  >
                    Classes
                  </h3>
                  {athlete.enrollments.length ? (
                    <div className="space-y-3">
                      {athlete.enrollments.map((enrollment) => {
                        const scheduleOptions = getScheduleOptions(enrollment, classOptions)
                        const selectedScheduleId =
                          scheduleSelections[enrollment.enrollmentId] ??
                          getDefaultScheduleSelection(enrollment, scheduleOptions)

                        return (
                          <ClassEnrollmentItem
                            key={enrollment.enrollmentId}
                            enrollment={enrollment}
                            classPaymentWaived={isClassPaymentWaived({
                              stripe_subscription_id: enrollment.stripeSubscriptionId,
                              subscription_status: enrollment.subscriptionStatus,
                            }, hasCheerEnrollment)}
                            canStartSubscription={
                              !hasCheerEnrollment &&
                              enrollment.status === "approved" &&
                              !isActiveSubscription(enrollment)
                            }
                            needsScheduleSelection={
                              enrollment.selectionRequired &&
                              !resolvedSelectionIds[enrollment.enrollmentId]
                            }
                            scheduleOptions={scheduleOptions}
                            selectedScheduleId={selectedScheduleId}
                            busyKey={busyKey}
                            canPay={canPay}
                            canManage={canManage}
                            onView={() => setSelectedEnrollment(enrollment)}
                            onPay={() => void startCheckout(
                              `/api/enrollments/${enrollment.enrollmentId}/checkout`,
                              `checkout-${enrollment.enrollmentId}`
                            )}
                            onCancel={() => setCancelTarget(enrollment)}
                            onScheduleChange={(value) =>
                              setScheduleSelections((current) => ({ ...current, [enrollment.enrollmentId]: value }))
                            }
                            onScheduleSave={() => void updateScheduleSelection(enrollment, selectedScheduleId)}
                          />
                        )
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                      No class enrollments yet.
                    </div>
                  )}
                </section>

                <section className="space-y-3" aria-labelledby={`${athlete.athleteId}-cheer-heading`}>
                  <h3
                    id={`${athlete.athleteId}-cheer-heading`}
                    className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                  >
                    Cheer Teams
                  </h3>
                  {athlete.cheerEnrollments.length ? (
                    <div className="space-y-3">
                      {athlete.cheerEnrollments.map((enrollment) => (
                        <CheerEnrollmentItem
                          key={enrollment.enrollmentId}
                          enrollment={enrollment}
                          contractSigned={isContractSigned(enrollment)}
                          busyKey={busyKey}
                          canPay={canPay}
                          canManage={canManage}
                          onView={() => setSelectedCheerEnrollment(enrollment)}
                          onReviewContract={() => setSelectedContractEnrollment(enrollment)}
                          onPay={() => void startCheckout(
                            `/api/cheer-enrollments/${enrollment.enrollmentId}/checkout`,
                            `cheer-checkout-${enrollment.enrollmentId}`
                          )}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                      No cheer team enrollments yet.
                    </div>
                  )}
                </section>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <ClassEnrollmentDetailsDialog
        enrollment={selectedEnrollment}
        onClose={() => setSelectedEnrollment(null)}
      />
      <CheerEnrollmentDetailsDialog
        enrollment={selectedCheerEnrollment}
        contractSigned={selectedCheerEnrollment ? isContractSigned(selectedCheerEnrollment) : false}
        onClose={() => setSelectedCheerEnrollment(null)}
      />
      <CancelRequestDialog
        target={cancelTarget}
        busy={Boolean(busyKey)}
        canceling={Boolean(cancelTarget && busyKey === `cancel-${cancelTarget.enrollmentId}`)}
        onClose={() => setCancelTarget(null)}
        onConfirm={(enrollment) => void cancelRequest(enrollment)}
      />

      {contractEnrollment ? (
        <CheerContractDialog
          enrollment={contractEnrollment}
          contract={contract}
          open
          onOpenChange={(open) => {
            if (!open) {
              setSelectedContractEnrollment(null)
            }
          }}
          onSigned={(enrollmentId, versionId) => {
            setSignedContractVersions((current) => ({ ...current, [enrollmentId]: versionId }))
            router.refresh()
          }}
        />
      ) : null}
    </section>
  )
}
