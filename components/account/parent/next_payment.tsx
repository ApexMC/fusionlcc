import { Suspense } from "react"
import { CalendarClock } from "lucide-react"
import Link from "next/link"

import { LoadingRegion } from "@/components/account/skeletons"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { BillingError, getCustomerBillingContext, getNextPayment } from "@/lib/account/customer-billing"
import { formatBillingMoney, type NextPayment } from "@/lib/account/customer-billing-types"
import { organizationTimeZone } from "@/lib/date_keys"

function formatChargeDate(seconds: number) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(seconds * 1000))
}

function describeMethod(methods: NextPayment["methods"]) {
  if (!methods.length) return null
  if (methods.length > 1) return `Charged to ${methods.length} saved payment methods`
  const [{ label, last4 }] = methods
  return `Charged to ${label.replace(/^\w/, (letter) => letter.toUpperCase())}${last4 ? ` ending in ${last4}` : ""}`
}

function PaymentDetails({ payment }: { payment: NextPayment }) {
  const method = describeMethod(payment.methods)

  return (
    <>
      <div>
        <p className="text-3xl font-bold tabular-nums text-foreground">
          {payment.amount === null ? "Amount varies" : formatBillingMoney(payment.amount, payment.currency)}
        </p>
        <p className="mt-1 font-medium text-foreground">{formatChargeDate(payment.date)}</p>
      </div>
      <ul className="space-y-1 text-sm text-muted-foreground">
        {payment.items.map((item) => (
          <li key={item.subscriptionId}>
            {item.name}
            {item.role ? ` ${item.role}` : ""}
            {item.athleteName ? ` · ${item.athleteName}` : ""}
          </li>
        ))}
      </ul>
      <div className="space-y-1 text-sm text-muted-foreground">
        {method ? <p>{method}</p> : null}
        {payment.creditApplied ? (
          <p>After {formatBillingMoney(payment.creditApplied, payment.currency)} of account credit</p>
        ) : null}
        {!payment.exact && payment.amount !== null ? <p>Before any credits, discounts, or taxes</p> : null}
      </div>
    </>
  )
}

async function NextPaymentBody() {
  let payment: NextPayment | null

  try {
    payment = await getNextPayment(await getCustomerBillingContext())
  } catch (error) {
    if (!(error instanceof BillingError)) {
      console.error("The next payment could not be loaded", error)
    }
    return <p className="text-sm text-muted-foreground">Your next payment could not be loaded. Please try again shortly.</p>
  }

  return payment ? (
    <PaymentDetails payment={payment} />
  ) : (
    <p className="text-sm text-muted-foreground">
      No upcoming payments. Monthly payments appear here once an enrollment is paid for.
    </p>
  )
}

/** The next automatic charge. Stripe is slower than the database, so it streams in. */
export function NextPaymentCard({ showBillingLink = false }: { showBillingLink?: boolean }) {
  return (
    <Card className="rounded-lg bg-white dark:bg-black">
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="text-lg">
          <h2 className="flex items-center gap-2">
            <CalendarClock className="size-4" aria-hidden="true" />
            Next payment
          </h2>
        </CardTitle>
        {showBillingLink ? (
          <Button asChild variant="outline">
            <Link href="/account/billing">View billing</Link>
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        <Suspense
          fallback={
            <LoadingRegion label="Loading your next payment…" className="space-y-3">
              <Skeleton className="h-9 w-32" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </LoadingRegion>
          }
        >
          <NextPaymentBody />
        </Suspense>
      </CardContent>
    </Card>
  )
}
