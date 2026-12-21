import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { ListRowsSkeleton } from "@/components/account/skeletons"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function ActivityLoading() {
  const route = adminDashboardRoutes.activity

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-5xl">
      <div className="flex w-full flex-wrap gap-2">
        {/* One pill per activity filter, sized to its label. */}
        {["w-24", "w-36", "w-36", "w-32", "w-20", "w-16", "w-24", "w-20", "w-24", "w-32", "w-32", "w-14", "w-24", "w-32", "w-24", "w-20"].map((width, index) => (
          <Skeleton key={index} className={`h-7 rounded-lg ${width}`} />
        ))}
      </div>
      <Card className="w-full bg-white dark:bg-black">
        <CardContent>
          <ListRowsSkeleton rows={10} />
        </CardContent>
      </Card>
    </AccountPageSkeleton>
  )
}
