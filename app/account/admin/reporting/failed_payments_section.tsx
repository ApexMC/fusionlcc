import Link from "next/link"
import { ExternalLink } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatBillingMoney } from "@/lib/account/customer-billing-types"
import { getFamiliesByCustomerId } from "@/lib/account/family-stripe"
import { getFailedPayments } from "@/lib/account/revenue"
import { organizationTimeZone } from "@/lib/date_keys"

function formatDate(seconds: number | null) {
  if (!seconds) return "—"
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(seconds * 1000))
}

/**
 * The open Stripe invoices behind the admin home's "Failed payments" count:
 * a charge failed, or a sent invoice is past due.
 */
export async function FailedPaymentsSection() {
  let invoices
  let families
  try {
    invoices = await getFailedPayments()
    families = await getFamiliesByCustomerId(invoices.map((invoice) => invoice.customerId))
  } catch (error) {
    console.error("Failed payments could not be loaded", error)
    invoices = null
    families = new Map()
  }

  return (
    <section id="failed-payments" className="w-full scroll-mt-36" aria-labelledby="failed-payments-title">
      <Card className="bg-white dark:bg-black">
        <CardHeader>
          <CardTitle id="failed-payments-title">Failed payments</CardTitle>
          <CardDescription>
            Open Stripe invoices where a charge failed or a sent invoice is past due. This is the list behind the
            dashboard count. Open a family to email a payment reminder.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!invoices ? (
            <p className="text-sm text-muted-foreground">Stripe could not be reached.</p>
          ) : !invoices.length ? (
            <p className="text-sm text-muted-foreground">No failed or overdue invoices.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm tabular-nums">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Family</th>
                    <th className="px-3 py-2 font-medium">Invoice</th>
                    <th className="px-3 py-2 text-right font-medium">Owed</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Next retry</th>
                    <th className="px-3 py-2 font-medium"><span className="sr-only">Stripe link</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {invoices.map((invoice) => {
                    const family = families.get(invoice.customerId)
                    return (
                      <tr key={invoice.invoiceId}>
                        <td className="px-3 py-2">
                          {family ? (
                            <Link href={`/account/admin/customers/${encodeURIComponent(family.parentId)}`} className="font-medium hover:underline">
                              {family.name}
                            </Link>
                          ) : (
                            <span>{invoice.customerName ?? invoice.customerEmail ?? "Unlinked Stripe customer"}</span>
                          )}
                          {!family && invoice.customerEmail ? <div className="text-xs text-muted-foreground">{invoice.customerEmail}</div> : null}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {invoice.number ?? invoice.invoiceId}
                          <div className="text-xs text-muted-foreground">Created {formatDate(invoice.created)}</div>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatBillingMoney(invoice.amountRemaining, invoice.currency)}</td>
                        <td className="px-3 py-2">
                          <Badge variant="destructive">
                            {invoice.attemptCount
                              ? `Failed ${invoice.attemptCount} ${invoice.attemptCount === 1 ? "time" : "times"}`
                              : `Overdue since ${formatDate(invoice.dueDate)}`}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{invoice.nextPaymentAttempt ? formatDate(invoice.nextPaymentAttempt) : "None scheduled"}</td>
                        <td className="px-3 py-2 text-right">
                          {invoice.hostedInvoiceUrl ? (
                            <a className="inline-flex items-center gap-1 text-xs font-medium underline" href={invoice.hostedInvoiceUrl} target="_blank" rel="noreferrer">
                              Invoice <ExternalLink className="size-3" aria-hidden="true" />
                            </a>
                          ) : null}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
