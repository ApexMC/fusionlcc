import { Clock } from "lucide-react"

import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function AdminTimeClockLoading() {
  const route = adminDashboardRoutes.timeClock

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-[90rem]">
      <Card className="w-full bg-white dark:bg-black">
        <CardHeader>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Clock className="size-4" />
                Coach Time Clock
              </CardTitle>
              <Skeleton className="mt-2 h-4 w-48" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-5 w-32 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex items-center justify-between gap-3 rounded-lg border p-4">
              <div className="space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-28" />
              </div>
              <div className="flex items-center gap-2">
                <Skeleton className="hidden h-5 w-24 rounded-full sm:block" />
                <Skeleton className="size-8 rounded-lg" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </AccountPageSkeleton>
  )
}
