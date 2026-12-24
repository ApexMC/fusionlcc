import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { TableSkeleton, ToolbarSkeleton } from "@/components/account/skeletons"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function SchedulesLoading() {
  const route = adminDashboardRoutes.schedules

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-[90rem]">
      <div className="flex flex-col gap-4">
        {/* Either tab may be opening, so the tabs and title stay neutral. */}
        <div className="flex h-12 items-center gap-6 border-b px-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-24" />
        </div>
        <Card className="w-full bg-white dark:bg-black">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-8 w-32 rounded-lg" />
            </div>
            <Skeleton className="h-4 w-full max-w-xl" />
          </CardHeader>
          <CardContent className="space-y-6">
            <ToolbarSkeleton filters={1} />
            <div className="space-y-3">
              <Skeleton className="h-5 w-32" />
              <div className="flex flex-wrap gap-2">
                {["w-14", "w-20", "w-22", "w-16", "w-24"].map((width, index) => (
                  <Skeleton key={index} className={`h-7 rounded-lg ${width}`} />
                ))}
              </div>
              <TableSkeleton
                tableFrom="xl"
                mobileRows={6}
                columns={[
                  "Program",
                  "Time",
                  "Coaches",
                  "Enrolled",
                  { label: "Status", shape: "badge" },
                  { align: "right", shape: "icon" },
                ]}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </AccountPageSkeleton>
  )
}
