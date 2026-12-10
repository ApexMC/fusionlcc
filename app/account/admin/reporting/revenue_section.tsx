import { CollectedRevenueChart } from "@/components/account/admin/revenue_chart"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatBillingMoney } from "@/lib/account/customer-billing-types"
import { getCollectedRevenue, getRecurringRevenueEstimate } from "@/lib/account/revenue"
import { organizationTimeZone } from "@/lib/date_keys"

function formatUpdated(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value))
}

function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-lg border bg-background p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      {detail ? <div className="text-xs text-muted-foreground">{detail}</div> : null}
    </div>
  )
}

/** Stripe revenue: recurring estimate and money actually collected. */
export async function RevenueSection() {
  const [estimate, collected] = await Promise.all([
    getRecurringRevenueEstimate().catch((error) => {
      console.error("Recurring revenue could not be estimated", error)
      return null
    }),
    getCollectedRevenue().catch((error) => {
      console.error("Collected revenue could not be loaded", error)
      return null
    }),
  ])
  const totals = collected?.months.reduce(
    (sum, month) => ({ collected: sum.collected + month.collected, refunded: sum.refunded + month.refunded }),
    { collected: 0, refunded: 0 }
  )

  return (
    <section id="revenue" className="w-full scroll-mt-24 space-y-4" aria-labelledby="revenue-title">
      <div>
        <h2 id="revenue-title" className="text-xl font-semibold">Revenue</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          From Stripe. Figures refresh every 15–60 minutes.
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
            {estimate ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <Figure label="Net estimate" value={formatBillingMoney(estimate.netMonthlyCents, estimate.currency)} detail="After discounts and fees" />
                <Figure
                  label="List price"
                  value={formatBillingMoney(estimate.grossMonthlyCents, estimate.currency)}
                  detail={`${formatBillingMoney(estimate.grossMonthlyCents - estimate.discountedMonthlyCents, estimate.currency)} in discounts`}
                />
                <Figure
                  label="Subscriptions"
                  value={estimate.subscriptionCount.toLocaleString()}
                  detail={[
                    estimate.pastDueCount ? `${estimate.pastDueCount} past due` : null,
                    estimate.skippedCount ? `${estimate.skippedCount} in other currencies left out` : null,
                    `Updated ${formatUpdated(estimate.generatedAt)}`,
                  ].filter(Boolean).join(" · ")}
                />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Stripe could not be reached.</p>
            )}
          </CardContent>
        </Card>
        <Card className="bg-white dark:bg-black">
          <CardHeader>
            <CardTitle>Collected by month</CardTitle>
            <CardDescription>
              {totals && collected
                ? `${formatBillingMoney(totals.collected, collected.currency)} collected and ${formatBillingMoney(totals.refunded, collected.currency)} refunded in the last 12 months. Paid invoices by payment date.`
                : "Paid invoices and refunds by month."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {collected ? (
              <CollectedRevenueChart months={collected.months} currency={collected.currency} />
            ) : (
              <p className="text-sm text-muted-foreground">Stripe could not be reached.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
