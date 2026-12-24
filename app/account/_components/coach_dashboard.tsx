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

// A shift closed overnight needs the coach's answer, so it outranks the clock itself.
function getTimeClockSummary({ activeEntry, entriesToConfirm }: CoachDashboardData["timeClock"]) {
  if (entriesToConfirm.length) {
    return {
      badge: "Confirm time",
      value: "Confirm time",
      detail: `${countLabel(entriesToConfirm.length, "shift", "shifts")} closed without a clock-out`,
      tone: "warning",
    } as const
  }

  return activeEntry
    ? ({ badge: "Clocked in", value: "Active", detail: "You are currently clocked in", tone: "success" } as const)
    : ({ badge: "Ready", value: "Ready", detail: "No active shift", tone: "default" } as const)
}

function getCoachDashboardLinks(data: CoachDashboardData, unfilled: number): DashboardNavItem[] {
  const timeClock = getTimeClockSummary(data.timeClock)

  return coachDashboardSections.map((section) =>
    section.href.endsWith("/sessions")
      ? { ...section, detail: attendanceReviewLabel(unfilled) }
      : {
          ...section,
          badge: timeClock.badge,
          tone: timeClock.tone,
          detail: countLabel(data.timeClock.recentEntries.length, "recent entry", "recent entries"),
        }
  )
}

function getCoachDashboardStats(data: CoachDashboardData, unfilled: number): DashboardStat[] {
  const timeClock = getTimeClockSummary(data.timeClock)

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
      value: timeClock.value,
      href: coachDashboardRoutes.timeClock.href,
      detail: timeClock.detail,
      tone: timeClock.tone,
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
