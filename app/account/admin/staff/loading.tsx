import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { SectionCardSkeleton, TableCardSkeleton } from "@/components/account/skeletons"
import { Skeleton } from "@/components/ui/skeleton"

export default function StaffLoading() {
  const route = adminDashboardRoutes.staff

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <SectionCardSkeleton title="Add a coach">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-8 w-full rounded-lg" />
            </div>
          ))}
          <Skeleton className="h-8 w-32 rounded-lg" />
        </SectionCardSkeleton>
        <TableCardSkeleton
          title="Coach accounts"
          toolbar={false}
          tableFrom="xl"
          rows={4}
          columns={["Name", "Email", "Phone", { label: "Status", shape: "badge" }, { align: "right", shape: "control" }]}
        />
      </div>
      <SectionCardSkeleton title="Schedule assignments" lines={4} />
    </AccountPageSkeleton>
  )
}
