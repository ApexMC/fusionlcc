import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { TableCardSkeleton } from "@/components/account/skeletons"

export default function SchedulesLoading() {
  const route = adminDashboardRoutes.schedules

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-[90rem]">
      <TableCardSkeleton
        title="Class Schedule"
        action
        tableFrom="xl"
        filters={2}
        columns={[
          "Class",
          "Day",
          "Start",
          "End",
          { label: "Status", shape: "badge" },
          "Capacity",
          { label: "Enrolled", align: "center" },
          { align: "right", shape: "control" },
        ]}
      />
      <TableCardSkeleton
        title="Cheer Schedule"
        action
        tableFrom="xl"
        toolbar={false}
        rows={4}
        columns={["Team", "Day", "Start", "End", { label: "Status", shape: "badge" }, { align: "right", shape: "control" }]}
      />
    </AccountPageSkeleton>
  )
}
