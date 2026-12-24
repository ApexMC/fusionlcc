import {
  AccountDashboardFrame,
  AccountSectionHeader,
} from "@/components/account/dashboard_navigation"
import { SchedulesWorkspace } from "@/components/account/admin/schedules/schedules_workspace"
import { getAssignedCoachIdsBySchedule } from "@/lib/account/coach-assignments"
import { getAdminSchedulesData } from "@/lib/account/data"
import { getCoachAccounts } from "@/lib/account/staff"
import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"

export default async function AdminSchedulesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminOwnerAccountSession()

  const [schedulesData, accounts, assignments, query] = await Promise.all([
    getAdminSchedulesData(),
    getCoachAccounts(),
    getAssignedCoachIdsBySchedule(),
    searchParams,
  ])
  const route = adminDashboardRoutes.schedules

  return (
    <AccountDashboardFrame className="max-w-[90rem]">
      <AccountSectionHeader
        title={route.title}
        description={route.description}
        icon={route.icon}
        backLabel="Dashboard"
      />
      <SchedulesWorkspace
        classSchedules={schedulesData.classSchedules}
        cheerSchedules={schedulesData.cheerSchedules}
        seasons={schedulesData.scheduleSeasons}
        classes={schedulesData.classBilling}
        teams={schedulesData.cheerBilling}
        coaches={accounts.map(({ userId, name, archived }) => ({ userId, name, archived }))}
        assignments={assignments.bySchedule}
        assignmentsAvailable={assignments.available}
        initialView={query.view === "cheer" ? "cheer" : "class"}
      />
    </AccountDashboardFrame>
  )
}
