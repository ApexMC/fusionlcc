import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import { AccountDashboardFrame } from "@/components/account/dashboard_navigation"
import { AthleteAttendance } from "@/components/account/admin/athlete_attendance"
import { getAthleteAttendanceData } from "@/lib/account/attendance-data"

export default async function AdminAthletesPage() {
  await requireAdminOwnerAccountSession()
  const data = await getAthleteAttendanceData({ includeReviewers: true })

  return (
    <AccountDashboardFrame className="max-w-[90rem]">
      <AthleteAttendance data={data} />
    </AccountDashboardFrame>
  )
}
