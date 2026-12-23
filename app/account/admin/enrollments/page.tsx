import {
  AccountDashboardFrame,
  AccountSectionHeader,
} from "@/components/account/dashboard_navigation"
import { EnrollmentsWorkspace } from "@/components/account/admin/enrollments/enrollments_workspace"
import { getAdminEnrollmentsData } from "@/lib/account/data"
import { getDateKeyInTimeZone } from "@/lib/date_keys"
import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"

export default async function AdminEnrollmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminOwnerAccountSession()

  const [enrollmentsData, query] = await Promise.all([getAdminEnrollmentsData(), searchParams])
  const route = adminDashboardRoutes.enrollments

  return (
    <AccountDashboardFrame className="max-w-[90rem]">
      <AccountSectionHeader
        title={route.title}
        description={route.description}
        icon={route.icon}
        backLabel="Dashboard"
      />
      <EnrollmentsWorkspace
        classEnrollments={enrollmentsData.allEnrollments}
        cheerEnrollments={enrollmentsData.cheerEnrollments}
        athletes={enrollmentsData.enrollmentAthletes}
        schedules={enrollmentsData.classSchedules}
        teams={enrollmentsData.cheerBilling}
        today={getDateKeyInTimeZone()}
        initialView={query.view === "cheer" ? "cheer" : "class"}
      />
    </AccountDashboardFrame>
  )
}
