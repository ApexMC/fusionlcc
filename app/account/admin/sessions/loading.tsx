import Link from "next/link"
import { CalendarOff } from "lucide-react"

import { SessionReviewSkeleton } from "@/components/account/admin/session_review/session_review_skeleton"
import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { Button } from "@/components/ui/button"

export default function SessionsLoading() {
  const route = adminDashboardRoutes.sessions

  return (
    <AccountPageSkeleton
      title={route.title}
      description={route.description}
      icon={route.icon}
      className="max-w-[90rem]"
      actions={
        <Button asChild variant="outline">
          <Link href="/account/admin/dead-weeks">
            <CalendarOff />
            Dead Weeks
          </Link>
        </Button>
      }
    >
      <SessionReviewSkeleton program="class" />
      <SessionReviewSkeleton program="cheer" />
    </AccountPageSkeleton>
  )
}
