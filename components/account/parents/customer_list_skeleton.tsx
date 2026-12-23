import { TableSkeleton, ToolbarSkeleton, type SkeletonColumn } from "@/components/account/skeletons"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

const customerColumns: SkeletonColumn[] = [
  { shape: "icon" },
  "Last Name",
  "First Name",
  { label: "Payment", shape: "badge" },
  { label: "Enrollments", shape: "badge" },
  "Email",
  "Phone",
  "Address",
]

/**
 * The Customer Accounts table before its first page arrives: the same card,
 * payment-summary tiles, toolbar and columns as `ParentList`. Wrap it in a
 * `LoadingRegion` so screen readers hear that it is loading.
 */
export function CustomerListSkeleton() {
  return (
    <Card className="w-full bg-white dark:bg-black">
      <div className="flex items-start justify-between gap-3 px-4">
        <h2 className="text-2xl font-bold">Customer Accounts</h2>
        <Skeleton className="h-8 w-9 rounded-lg" />
      </div>
      <div className="grid grid-cols-2 gap-2 px-4 sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="rounded-lg border bg-background p-3">
            <Skeleton className="my-0.5 h-3 w-20" />
            <Skeleton className="mt-2 mb-1 h-6 w-10" />
            <Skeleton className="my-0.5 h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="mb-3 flex flex-col gap-3 px-4 lg:flex-row lg:items-center lg:justify-between">
        <ToolbarSkeleton filters={3} />
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="px-4">
        <TableSkeleton columns={customerColumns} rows={8} mobileRows={6} tableFrom="xl" />
      </div>
    </Card>
  )
}
