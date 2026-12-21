import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { StatGridSkeleton } from "@/components/account/skeletons"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function AthletesLoading() {
  const route = adminDashboardRoutes.athletes

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-[90rem]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-60 flex-col gap-1 text-sm font-medium">
          Attendance season
          <Skeleton className="h-10 w-60 rounded-md" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28 rounded-lg" />
          <Skeleton className="h-8 w-28 rounded-lg" />
        </div>
      </div>
      <Skeleton className="h-4 w-full max-w-3xl" />
      <StatGridSkeleton labels={["Athletes", "Approaching limit", "At / over limit", "Missing attendance"]} />
      <Card>
        <CardContent className="space-y-5 pt-6">
          <div className="grid gap-4 md:grid-cols-3">
            {["Search athletes / parents", "Team / class", "Attendance standing"].map((label) => (
              <div key={label} className="flex flex-col gap-1 text-sm font-medium">
                {label}
                <Skeleton className="h-10 w-full rounded-md" />
              </div>
            ))}
          </div>
          <Skeleton className="h-4 w-40" />
          <ul className="space-y-3">
            {Array.from({ length: 5 }, (_, index) => (
              <li
                key={index}
                className="grid gap-4 rounded-lg border p-4 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)] lg:gap-6"
              >
                <div className="space-y-2">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-3 w-28" />
                  <Skeleton className="h-5 w-24 rounded-full" />
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {Array.from({ length: 4 }, (_, cell) => (
                    <Skeleton key={cell} className="h-14 w-full rounded-lg" />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </AccountPageSkeleton>
  )
}
