import { SectionCardSkeleton, TableSkeleton } from "@/components/account/skeletons"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

// Bar heights for the collected-by-month chart placeholder (12 months).
const barHeights = ["h-1/3", "h-1/2", "h-2/5", "h-3/5", "h-1/2", "h-2/3", "h-3/4", "h-3/5", "h-4/5", "h-2/3", "h-3/4", "h-1/2"]

function FigureSkeleton() {
  return (
    <div className="rounded-lg border bg-background p-3">
      <Skeleton className="my-0.5 h-3 w-24" />
      <Skeleton className="mt-2 h-6 w-28" />
      <Skeleton className="mt-1.5 h-3 w-36" />
    </div>
  )
}

/** `RevenueSection` while Stripe answers. Copy that never changes stays real. */
export function RevenueSectionSkeleton() {
  return (
    <section id="revenue" className="w-full scroll-mt-36 space-y-4" aria-labelledby="revenue-title" aria-busy="true">
      <div>
        <h2 id="revenue-title" className="text-xl font-semibold">Revenue</h2>
        <p role="status" className="mt-1 text-sm text-muted-foreground">
          Loading revenue from Stripe…
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Card className="bg-white dark:bg-black">
          <CardHeader>
            <CardTitle>Estimated monthly recurring revenue</CardTitle>
            <CardDescription>
              Prices × quantities on active and past-due subscriptions, less current coupons and estimated fees.
              Taxes, credits, and one-off charges are not included.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <FigureSkeleton />
              <FigureSkeleton />
              <FigureSkeleton />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white dark:bg-black">
          <CardHeader>
            <CardTitle>Collected by month</CardTitle>
            <Skeleton className="mt-1 h-4 w-3/4" />
          </CardHeader>
          <CardContent>
            <div className="flex h-72 items-end gap-2 border-b border-l px-2 pb-px" aria-hidden="true">
              {barHeights.map((height, index) => (
                <Skeleton key={index} className={`flex-1 rounded-b-none ${height}`} />
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}

/** `FailedPaymentsSection` while Stripe answers. */
export function FailedPaymentsSkeleton() {
  return (
    <section id="failed-payments" className="w-full scroll-mt-36" aria-busy="true">
      <Card className="bg-white dark:bg-black">
        <CardHeader>
          <CardTitle>Failed payments</CardTitle>
          <CardDescription>
            Open Stripe invoices where a charge failed or a sent invoice is past due. This is the list behind the
            dashboard count. Open a family to email a payment reminder.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <span role="status" className="sr-only">Loading failed payments from Stripe…</span>
          <TableSkeleton
            rows={3}
            mobileRows={2}
            columns={[
              "Family",
              "Invoice",
              { label: "Owed", align: "right" },
              { label: "Status", shape: "badge" },
              "Next retry",
              { shape: "icon", align: "right" },
            ]}
          />
        </CardContent>
      </Card>
    </section>
  )
}

/** The database-backed analytics and exports below the Stripe sections. */
export function ReportingAnalyticsSkeleton() {
  return (
    <div className="flex w-full flex-col gap-4">
      <Skeleton className="h-6 w-32" />
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCardSkeleton>
          <Skeleton className="h-56 w-full rounded-lg" />
        </SectionCardSkeleton>
        <SectionCardSkeleton>
          <Skeleton className="h-56 w-full rounded-lg" />
        </SectionCardSkeleton>
      </div>
    </div>
  )
}
