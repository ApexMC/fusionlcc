import { SessionReviewSkeleton } from "@/components/account/admin/session_review/session_review_skeleton"
import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { coachDashboardRoutes } from "@/components/account/dashboard_routes"

export default function CoachSessionsLoading() {
  const route = coachDashboardRoutes.sessions

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-[90rem]">
      <SessionReviewSkeleton program="class" />
      <SessionReviewSkeleton program="cheer" />
    </AccountPageSkeleton>
  )
}
