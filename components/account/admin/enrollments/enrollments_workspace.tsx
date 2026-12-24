"use client"

import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { Dumbbell, Trophy } from "lucide-react"

import { CheerEnrollmentManagement } from "@/components/account/admin/cheer_enrollment_management"
import { EnrollmentManagement } from "@/components/account/admin/enrollment_management"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import { isClassPaymentWaiverCheerEnrollment, isCurrentParentEnrollment } from "@/lib/account/parent-enrollments"
import type {
  AdminEnrollmentAthleteOption,
  CheerBillingRecord,
  CheerEnrollmentDisplayRecord,
  ClassScheduleDisplayRecord,
  EnrollmentDisplayRecord,
} from "@/lib/account/types"

export type EnrollmentsView = "class" | "cheer"

function countPending(enrollments: { status: string }[]) {
  return enrollments.filter((enrollment) => enrollment.status.trim().toLowerCase() === "pending").length
}

function ViewTab({
  view,
  label,
  icon: Icon,
  pending,
}: {
  view: EnrollmentsView
  label: string
  icon: LucideIcon
  pending: number
}) {
  return (
    <TabsTrigger value={view} className="flex-1 sm:flex-none">
      <Icon aria-hidden="true" />
      {label}
      {/* Requests in the other tab would otherwise wait unseen. */}
      {pending ? (
        <Badge variant="warning">
          {pending}
          <span className="whitespace-pre max-sm:sr-only"> to review</span>
        </Badge>
      ) : null}
    </TabsTrigger>
  )
}

/** Class and cheer enrollments side by side in tabs, sharing one search. */
export function EnrollmentsWorkspace({
  classEnrollments,
  cheerEnrollments,
  athletes,
  schedules,
  teams,
  today,
  initialView,
}: {
  classEnrollments: EnrollmentDisplayRecord[]
  cheerEnrollments: CheerEnrollmentDisplayRecord[]
  athletes: AdminEnrollmentAthleteOption[]
  schedules: ClassScheduleDisplayRecord[]
  teams: CheerBillingRecord[]
  today: string
  initialView: EnrollmentsView
}) {
  const [view, setView] = React.useState(initialView)
  const [query, setQuery] = React.useState("")
  const waivedAthleteIds = React.useMemo(
    () =>
      new Set(
        cheerEnrollments
          .filter(isClassPaymentWaiverCheerEnrollment)
          .flatMap((enrollment) => (enrollment.athleteId ? [enrollment.athleteId] : []))
      ),
    [cheerEnrollments]
  )
  const billedClassAthleteIds = React.useMemo(
    () =>
      new Set(
        classEnrollments
          .filter(
            (enrollment) =>
              isCurrentParentEnrollment(enrollment) &&
              enrollment.stripeSubscriptionId &&
              !isEndedSubscription(enrollment.subscriptionStatus ?? "")
          )
          .flatMap((enrollment) => (enrollment.athleteId ? [enrollment.athleteId] : []))
      ),
    [classEnrollments]
  )

  function selectView(value: string) {
    const nextView: EnrollmentsView = value === "cheer" ? "cheer" : "class"
    setView(nextView)
    // Keeps the tab across reloads and in shared links.
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${nextView === "cheer" ? "?view=cheer" : ""}`
    )
  }

  return (
    <Tabs value={view} onValueChange={selectView}>
      <TabsList aria-label="Enrollment program">
        <ViewTab view="class" label="Classes" icon={Dumbbell} pending={countPending(classEnrollments)} />
        <ViewTab view="cheer" label="Cheer" icon={Trophy} pending={countPending(cheerEnrollments)} />
      </TabsList>
      <TabsContent value="class">
        <EnrollmentManagement
          enrollments={classEnrollments}
          athletes={athletes}
          schedules={schedules}
          waivedAthleteIds={waivedAthleteIds}
          today={today}
          query={query}
          onQueryChange={setQuery}
        />
      </TabsContent>
      <TabsContent value="cheer">
        <CheerEnrollmentManagement
          enrollments={cheerEnrollments}
          athletes={athletes}
          teams={teams}
          billedClassAthleteIds={billedClassAthleteIds}
          today={today}
          query={query}
          onQueryChange={setQuery}
        />
      </TabsContent>
    </Tabs>
  )
}
