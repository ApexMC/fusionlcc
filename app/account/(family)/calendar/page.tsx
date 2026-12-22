import type { Metadata } from "next"

import { requireParentAccountSession } from "@/app/account/_lib/route-guards"
import { AccountDashboardFrame, DashboardHeader } from "@/components/account/dashboard_navigation"
import { ParentCalendar } from "@/components/account/parent_calendar"
import { hasFamilyPermission } from "@/lib/account/auth"
import { getParentDashboardData } from "@/lib/account/data"
import { personalCalendarDaysAhead } from "@/lib/calendar"
import { getDateKeyInTimeZone } from "@/lib/date_keys"

export const metadata: Metadata = { title: "Schedule" }

export default async function ParentCalendarPage() {
  const session = await requireParentAccountSession()
  const todayDateKey = getDateKeyInTimeZone()
  const { calendar } = await getParentDashboardData(session.primaryUserId ?? session.userId, todayDateKey)

  return (
    <AccountDashboardFrame>
      <DashboardHeader
        title="Schedule"
        description={`Class sessions and cheer practices for the next ${personalCalendarDaysAhead} days. Select one to report an absence.`}
      />
      <ParentCalendar
        {...calendar}
        todayDateKey={todayDateKey}
        daysAhead={personalCalendarDaysAhead}
        canReportAbsences={hasFamilyPermission(session, "manage")}
        canResetFeed={hasFamilyPermission(session, "manage")}
      />
    </AccountDashboardFrame>
  )
}
