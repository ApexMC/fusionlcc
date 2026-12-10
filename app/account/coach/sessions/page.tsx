import {
  AccountDashboardFrame,
  AccountSectionHeader,
} from "@/components/account/dashboard_navigation"
import { ClassSessionReview } from "@/components/account/admin/class_session_review"
import { requireCoachAccountSession } from "@/app/account/_lib/route-guards"
import { getAdminSessionsData } from "@/lib/account/data"
import { coachDashboardRoutes } from "@/components/account/dashboard_routes"
import { getCheerAttendanceData } from "@/lib/account/attendance-data"
import { CheerSessionReview } from "@/components/account/admin/cheer_session_review"
import { getCoachScope } from "@/lib/account/coach-assignments"

export default async function CoachSessionsPage() {
  const session = await requireCoachAccountSession()
  const scope = await getCoachScope(session)
  const [sessions, attendance] = await Promise.all([
    getAdminSessionsData({ scope }),
    getCheerAttendanceData(),
  ])
  const route = coachDashboardRoutes.sessions
  const hasAssignments = scope.kind === "assigned"
  const noAssignedSessions =
    hasAssignments && !sessions.classSessions.length && !sessions.cheerSessions.length

  return (
    <AccountDashboardFrame className="max-w-[90rem]">
      <AccountSectionHeader
        title={route.title}
        description={
          hasAssignments
            ? "Sessions on the class and team schedules assigned to you."
            : route.description
        }
        icon={route.icon}
        backLabel="Dashboard"
      />
      {noAssignedSessions ? (
        <p className="rounded-lg border bg-white p-4 text-sm text-muted-foreground dark:bg-black">
          No schedules are assigned to you yet. Ask an admin to assign you to the
          classes or teams you coach.
        </p>
      ) : null}
      <ClassSessionReview sessions={sessions.classSessions} />
      <CheerSessionReview sessions={sessions.cheerSessions} attendance={attendance} />
    </AccountDashboardFrame>
  )
}
