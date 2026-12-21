import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { SectionCardSkeleton, TableCardSkeleton } from "@/components/account/skeletons"
import { Skeleton } from "@/components/ui/skeleton"

export default function ContractLoading() {
  const route = adminDashboardRoutes.contract

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-6xl">
      <div className="grid w-full gap-3 sm:grid-cols-2">
        {["Contract in use", "Signed"].map((label) => (
          <div key={label} className="rounded-lg border bg-card p-4">
            <Skeleton className="my-1 h-3 w-28" />
            <Skeleton className="mt-2 h-6 w-32" />
            <Skeleton className="mt-2 h-3 w-48" />
          </div>
        ))}
      </div>
      <SectionCardSkeleton lines={8} />
      <TableCardSkeleton
        title="Signatures"
        filters={1}
        columns={[
          "Athlete",
          "Family",
          "Team",
          { label: "Contract", shape: "badge" },
          "Version",
          "Signed by",
        ]}
      />
    </AccountPageSkeleton>
  )
}
