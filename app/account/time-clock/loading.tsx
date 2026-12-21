import { Clock, NotebookTabs } from "lucide-react"

import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { coachDashboardRoutes } from "@/components/account/dashboard_routes"
import { TableSkeleton } from "@/components/account/skeletons"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function TimeClockLoading() {
  const route = coachDashboardRoutes.timeClock

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-6xl">
      <Card className="w-full bg-white dark:bg-black">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="size-4" />
            Time Clock
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
            <div className="rounded-lg border p-4">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="mt-5 h-8 w-32" />
              <Skeleton className="mt-3 h-4 w-64 max-w-full" />
            </div>
            <div className="space-y-3 rounded-lg border p-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-12 w-full rounded-lg" />
            </div>
          </div>
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <NotebookTabs className="size-4 text-muted-foreground" />
              <h3 className="font-semibold">Recent Entries</h3>
            </div>
            <TableSkeleton
              rows={5}
              columns={[
                "Date",
                "Clock In",
                "Clock Out",
                "Hours",
                "Notes",
                { label: "Status", shape: "badge" },
                { label: "Actions", align: "right", shape: "control" },
              ]}
            />
          </div>
        </CardContent>
      </Card>
    </AccountPageSkeleton>
  )
}
