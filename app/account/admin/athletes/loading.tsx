import { AthleteTableHeader } from "@/components/account/admin/athlete_attendance_table"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table"

const chipWidths = ["w-14", "w-24", "w-22", "w-36", "w-32"]
const nameWidths = ["w-32", "w-28", "w-36", "w-24"]

export default function AthletesLoading() {
  const route = adminDashboardRoutes.athletes

  return (
    <AccountPageSkeleton
      title={route.title}
      description={route.description}
      icon={route.icon}
      className="max-w-[90rem]"
      actions={
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28 rounded-lg" />
          <Skeleton className="h-8 w-28 rounded-lg" />
        </div>
      }
    >
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Skeleton className="h-8 w-full rounded-lg sm:w-64" />
            <Skeleton className="h-8 w-full rounded-lg sm:w-64" />
            <Skeleton className="h-8 w-full rounded-lg sm:w-52" />
            <Skeleton className="h-7 w-36 rounded-lg" />
          </div>
          <div className="flex flex-wrap gap-2">
            {chipWidths.map((width) => (
              <Skeleton key={width} className={`h-7 rounded-lg ${width}`} />
            ))}
          </div>
          <div className="flex h-7 items-center">
            <Skeleton className="h-4 w-56" />
          </div>
          <div className="space-y-2 lg:hidden">
            <Skeleton className="h-4 w-64" />
            <ul className="divide-y rounded-md border">
              {Array.from({ length: 8 }, (_, row) => (
                <li key={row} className="space-y-2 p-3 pl-9">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className={`h-4 ${nameWidths[row % nameWidths.length]}`} />
                    <Skeleton className="h-5 w-24 rounded-lg" />
                  </div>
                  <Skeleton className="h-3 w-40" />
                </li>
              ))}
            </ul>
          </div>
          <div className="hidden overflow-hidden rounded-md border lg:block">
            <Table>
              <AthleteTableHeader />
              <TableBody>
                {Array.from({ length: 12 }, (_, row) => (
                  <TableRow key={row} className="hover:bg-transparent">
                    <TableCell className="pl-7.5">
                      <Skeleton className={`h-6 ${nameWidths[row % nameWidths.length]}`} />
                    </TableCell>
                    <TableCell>
                      <Skeleton className={`h-4 ${nameWidths[(row + 2) % nameWidths.length]}`} />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-5 w-24 rounded-lg" />
                    </TableCell>
                    {Array.from({ length: 5 }, (_, cell) => (
                      <TableCell key={cell}>
                        <Skeleton className="ml-auto h-4 w-7" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </AccountPageSkeleton>
  )
}
