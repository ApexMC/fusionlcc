import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { ListRowsSkeleton, SectionCardSkeleton } from "@/components/account/skeletons"
import { Skeleton } from "@/components/ui/skeleton"

export default function AnnouncementsLoading() {
  const route = adminDashboardRoutes.announcements

  return (
    <AccountPageSkeleton
      title={route.title}
      description="Control the site-wide banner and email groups of families."
      icon={route.icon}
      className="max-w-5xl"
    >
      <SectionCardSkeleton title="Banner Messages">
        <ListRowsSkeleton rows={3} />
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-8 w-40 rounded-lg" />
      </SectionCardSkeleton>
      <SectionCardSkeleton>
        <Skeleton className="h-8 w-full rounded-lg" />
        <Skeleton className="h-8 w-full rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
        <Skeleton className="h-8 w-32 rounded-lg" />
      </SectionCardSkeleton>
    </AccountPageSkeleton>
  )
}
