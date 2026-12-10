import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import {
  AccountDashboardFrame,
  AccountSectionHeader,
} from "@/components/account/dashboard_navigation"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { ScheduleCoachAssignments } from "@/components/account/admin/schedule_coach_assignments"
import { StaffManager } from "@/components/account/admin/staff_manager"
import { getScheduleAssignmentData } from "@/lib/account/schedule-assignment-data"
import { getCoachAccounts } from "@/lib/account/staff"

export default async function AdminStaffPage() {
  await requireAdminOwnerAccountSession()
  const [accounts, assignmentData] = await Promise.all([
    getCoachAccounts(),
    getScheduleAssignmentData(),
  ])
  const route = adminDashboardRoutes.staff
  const assignableCoaches = accounts
    .filter((account) => !account.archived)
    .map((account) => ({ userId: account.userId, name: account.name }))

  return (
    <AccountDashboardFrame>
      <AccountSectionHeader
        title={route.title}
        description={route.description}
        icon={route.icon}
        backLabel="Dashboard"
      />
      <StaffManager accounts={accounts} />
      <ScheduleCoachAssignments
        available={assignmentData.available}
        schedules={assignmentData.schedules}
        coaches={assignableCoaches}
      />
    </AccountDashboardFrame>
  )
}
