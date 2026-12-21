import { TableSkeleton } from "@/components/account/skeletons"
import { Skeleton } from "@/components/ui/skeleton"

/** Body of the family Billing card while Stripe answers: tiles, subscriptions, invoices. */
export function FamilyBillingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="rounded-lg border bg-background p-3">
            <Skeleton className="my-0.5 h-3 w-24" />
            <Skeleton className="mt-2 h-6 w-24" />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Subscriptions</h3>
        <Skeleton className="h-14 w-full rounded-lg" />
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Recent invoices</h3>
        <TableSkeleton
          rows={3}
          mobileRows={2}
          columns={["Date", "Description", "Amount", { label: "Status", shape: "badge" }, { shape: "icon", align: "right" }]}
        />
      </div>
    </div>
  )
}
