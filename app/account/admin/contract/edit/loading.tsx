import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { SectionCardSkeleton } from "@/components/account/skeletons"
import { Skeleton } from "@/components/ui/skeleton"

export default function EditContractLoading() {
  const route = adminDashboardRoutes.contract

  return (
    <AccountPageSkeleton
      description="Changes save to a private draft. Families keep seeing the current contract until you publish."
      icon={route.icon}
      backHref={route.href}
      backLabel="Cheer Contract"
      label="Loading contract draft…"
      className="max-w-[100rem]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-4 w-48" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-24 rounded-lg" />
          <Skeleton className="h-8 w-28 rounded-lg" />
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCardSkeleton lines={10} />
        <SectionCardSkeleton lines={10} />
      </div>
    </AccountPageSkeleton>
  )
}
