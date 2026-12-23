import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { TableSkeleton, ToolbarSkeleton } from "@/components/account/skeletons"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

function EnrollmentCardSkeleton({ title, program }: { title: string; program: string }) {
  return (
    <Card className="w-full bg-white dark:bg-black">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>{title}</CardTitle>
          <Skeleton className="h-8 w-36 rounded-lg" />
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <ToolbarSkeleton filters={1} />
        <div className="rounded-lg border bg-muted/50 p-3">
          <h3 className="font-semibold">Pending Review</h3>
          <Skeleton className="mt-2 h-4 w-56" />
        </div>
        <TableSkeleton
          tableFrom="xl"
          mobileRows={6}
          columns={[
            "ID",
            "Athlete",
            "Parent",
            program,
            { label: "Status", shape: "badge" },
            { label: "Payment", shape: "badge" },
            "Requested",
            { label: "Update", align: "right", shape: "control" },
          ]}
        />
      </CardContent>
    </Card>
  )
}

export default function EnrollmentsLoading() {
  const route = adminDashboardRoutes.enrollments

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-[90rem]">
      <EnrollmentCardSkeleton title="Enrollment Management" program="Class" />
      <EnrollmentCardSkeleton title="Cheer Enrollment Management" program="Team" />
    </AccountPageSkeleton>
  )
}
