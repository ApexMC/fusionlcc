import { attendanceReviewLabel, countLabel } from "@/app/account/_lib/dashboard-format"
import {
  AccountDashboardFrame,
  DashboardHeader,
  DashboardLinkGrid,
  DashboardStatGrid,
  type DashboardNavItem,
  type DashboardStat,
} from "@/components/account/dashboard_navigation"
import { coachDashboardRoutes } from "@/components/account/dashboard_routes"
import type { AccountSession } from "@/lib/account/auth"
import { getCoachScope, scopeAllows } from "@/lib/account/coach-assignments"
import { getCoachDashboardData } from "@/lib/account/data"
import type { ClassSessionDisplayRecord, CoachDashboardData } from "@/lib/account/types"
import { getDateKey, getDateKeyInTimeZone } from "@/lib/date_keys"

const coachDashboardSections = [
  coachDashboardRoutes.sessions,
  coachDashboardRoutes.timeClock,
] satisfies DashboardNavItem[]

function needsAttendanceReview(session: ClassSessionDisplayRecord, todayDateKey: string) {
  const status = session.status?.trim().toLowerCase() || "scheduled"
  const dateKey = getDateKey(session.sessionDate)

  if (status === "canceled" || status === "cancelled") return false
  if (dateKey && dateKey > todayDateKey && status === "scheduled") return false

  return (
    session.expectedAthletes.length > 0 &&
    session.expectedAthletes.some((athlete) => !athlete.attendanceStatus)
  )
}

function getCoachDashboardLinks(data: CoachDashboardData, unfilled: number): DashboardNavItem[] {
  return coachDashboardSections.map((section) =>
    section.href.endsWith("/sessions")
      ? { ...section, detail: attendanceReviewLabel(unfilled) }
      : {
          ...section,
          badge: data.timeClock.activeEntry ? "Clocked in" : "Ready",
          tone: data.timeClock.activeEntry ? "success" : "default",
          detail: countLabel(data.timeClock.recentEntries.length, "recent entry", "recent entries"),
        }
  )
}

function getCoachDashboardStats(data: CoachDashboardData, unfilled: number): DashboardStat[] {
  return [
    {
      label: "Session Attendance",
      value: unfilled.toLocaleString(),
      href: coachDashboardRoutes.sessions.href,
      detail: unfilled ? "Need attendance review" : "Attendance is caught up",
      tone: unfilled ? "warning" : "success",
    },
    {
      label: "Time clock",
      value: data.timeClock.activeEntry ? "Active" : "Ready",
      href: coachDashboardRoutes.timeClock.href,
      detail: data.timeClock.activeEntry ? "You are currently clocked in" : "No active shift",
      tone: data.timeClock.activeEntry ? "success" : "default",
    },
  ]
}

export async function CoachDashboard({ session }: { session: AccountSession }) {
  const [data, scope] = await Promise.all([
    getCoachDashboardData(session.userId),
    getCoachScope(session),
  ])
  const todayDateKey = getDateKeyInTimeZone()
  // Coaches assigned to schedules only count their own sessions.
  const unfilled = data.classSessions.filter(
    (classSession) =>
      scopeAllows(scope, "class", classSession.scheduleId) &&
      needsAttendanceReview(classSession, todayDateKey)
  ).length

  return (
    <AccountDashboardFrame className="max-w-5xl">
      <DashboardHeader
        eyebrow="Coach"
        title="Coach Dashboard"
        description="Open your session review or time clock workspace without sorting through admin tools."
      />
      <DashboardStatGrid stats={getCoachDashboardStats(data, unfilled)} />
      <DashboardLinkGrid items={getCoachDashboardLinks(data, unfilled)} className="xl:grid-cols-2" />
    </AccountDashboardFrame>
  )
}
