import { CalendarDays } from "lucide-react"

import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function CalendarLoading() {
  return (
    <AccountPageSkeleton
      title="My Calendar"
      description="View class sessions and cheer practices for your athletes."
      icon={CalendarDays}
      backLabel="Account"
    >
      <Card className="min-w-0 rounded-lg bg-white dark:bg-black">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-6 w-40" />
          <div className="flex gap-2">
            <Skeleton className="size-8 rounded-lg" />
            <Skeleton className="h-8 w-20 rounded-lg" />
            <Skeleton className="size-8 rounded-lg" />
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center gap-3 rounded-lg border p-3">
              <Skeleton className="size-12 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-48 max-w-full" />
                <Skeleton className="h-3 w-32" />
              </div>
              <Skeleton className="hidden h-5 w-20 rounded-full sm:block" />
            </div>
          ))}
        </CardContent>
      </Card>
    </AccountPageSkeleton>
  )
}
