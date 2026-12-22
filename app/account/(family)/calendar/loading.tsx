import { AccountDashboardFrame, DashboardHeader } from "@/components/account/dashboard_navigation"
import { LoadingRegion } from "@/components/account/skeletons"
import { Skeleton } from "@/components/ui/skeleton"
import { personalCalendarDaysAhead } from "@/lib/calendar"

export default function CalendarLoading() {
  return (
    <AccountDashboardFrame>
      <DashboardHeader
        title="Schedule"
        description={`Class sessions and cheer practices for the next ${personalCalendarDaysAhead} days. Select one to report an absence.`}
      />
      <LoadingRegion label="Loading your schedule…" className="space-y-2">
        <Skeleton className="mb-4 h-8 w-full rounded-lg sm:w-72" />
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex items-center gap-3 rounded-lg border bg-background p-3">
            <Skeleton className="h-16 w-14 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
        ))}
      </LoadingRegion>
    </AccountDashboardFrame>
  )
}
