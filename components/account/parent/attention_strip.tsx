import { Suspense } from "react"
import { AlertTriangle, CircleAlert, CreditCard } from "lucide-react"

import { CheckoutButton } from "@/components/account/parent/checkout_button"
import { SectionLink } from "@/components/navigation/section-link"
import { Button } from "@/components/ui/button"
import {
  BillingError,
  getBillingAlerts,
  getCustomerBillingContext,
} from "@/lib/account/customer-billing"
import { formatBillingMoney } from "@/lib/account/customer-billing-types"
import type { AttentionItem } from "@/lib/account/parent-attention"
import { cn } from "@/lib/utils"

const toneClasses: Record<AttentionItem["tone"], string> = {
  danger: "border-destructive/30 bg-destructive/5",
  warning: "border-amber-500/30 bg-amber-500/5",
  info: "border-border bg-muted/40",
}

function AttentionRow({ item, canPay }: { item: AttentionItem; canPay: boolean }) {
  const Icon = item.tone === "danger" ? CircleAlert : item.id.startsWith("card:") ? CreditCard : AlertTriangle
  const external = /^https?:/.test(item.href)

  return (
    <li className={cn("flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between", toneClasses[item.tone])}>
      <div className="flex min-w-0 gap-3">
        <Icon
          className={cn(
            "mt-0.5 size-4 shrink-0",
            item.tone === "danger" ? "text-destructive" : "text-amber-600 dark:text-amber-400"
          )}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">{item.title}</p>
          <p className="text-sm text-muted-foreground">{item.detail}</p>
        </div>
      </div>
      <div className="shrink-0 self-start sm:self-center">
        {item.checkoutPath && canPay ? (
          <CheckoutButton path={item.checkoutPath} label={item.actionLabel} description={item.title} />
        ) : (
          <Button asChild variant={item.tone === "danger" ? "destructive" : "outline"}>
            {external ? (
              <a href={item.href} target="_blank" rel="noopener noreferrer">{item.actionLabel}</a>
            ) : (
              <SectionLink href={item.href}>{item.checkoutPath ? "View enrollment" : item.actionLabel}</SectionLink>
            )}
          </Button>
        )}
      </div>
    </li>
  )
}

function Strip({
  items,
  canPay,
  checkingBilling,
}: {
  items: AttentionItem[]
  canPay: boolean
  checkingBilling: boolean
}) {
  if (!items.length) return null

  return (
    <section aria-labelledby="attention-heading" className="space-y-3 rounded-lg border bg-white p-4 dark:bg-black">
      <div className="flex items-center justify-between gap-3">
        <h2 id="attention-heading" className="text-lg font-semibold text-foreground">
          Needs your attention
        </h2>
        {checkingBilling ? <span className="text-xs text-muted-foreground">Checking billing…</span> : null}
      </div>
      <ul className="space-y-2">
        {items.map((item) => <AttentionRow key={item.id} item={item} canPay={canPay} />)}
      </ul>
    </section>
  )
}

function formatDue(seconds: number | null) {
  return seconds
    ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(seconds * 1000))
    : null
}

async function getBillingAttentionItems(canPay: boolean): Promise<AttentionItem[]> {
  const billingItems: AttentionItem[] = []

  try {
    const alerts = await getBillingAlerts(await getCustomerBillingContext())
    for (const alert of alerts) {
      if (alert.kind === "open_invoice") {
        const due = formatDue(alert.dueDate)
        billingItems.push({
          id: `invoice:${alert.invoiceId}`,
          tone: "danger",
          title: alert.failed ? "A payment failed" : "An invoice is past due",
          detail: `${formatBillingMoney(alert.amountRemaining, alert.currency)} is still owed${alert.number ? ` on invoice ${alert.number}` : ""}${due ? ` (due ${due})` : ""}.`,
          href: canPay && alert.paymentUrl ? alert.paymentUrl : "/account/billing#invoices",
          actionLabel: canPay && alert.paymentUrl ? "Pay invoice" : "View billing",
        })
      } else {
        billingItems.push({
          id: `card:${alert.last4 ?? alert.expiry}`,
          tone: alert.expired ? "danger" : "warning",
          title: alert.expired ? "Your default card has expired" : "Your default card expires soon",
          detail: `${alert.label.replace(/^\w/, (letter) => letter.toUpperCase())}${alert.last4 ? ` ending in ${alert.last4}` : ""} expires ${alert.expiry}. Add a new card so subscriptions keep running.`,
          href: "/account/billing#payment-methods",
          actionLabel: canPay ? "Update card" : "View billing",
        })
      }
    }
  } catch (error) {
    if (!(error instanceof BillingError)) {
      console.error("Billing alerts could not be loaded", error)
    }
  }

  return billingItems
}

async function BillingAttention({ items, canPay }: { items: AttentionItem[]; canPay: boolean }) {
  return <Strip items={[...(await getBillingAttentionItems(canPay)), ...items]} canPay={canPay} checkingBilling={false} />
}

/**
 * Tasks above the dashboard stats. Enrollment tasks render immediately;
 * failed payments and expiring cards stream in from Stripe. Empty when there
 * are none, so the stats stay at the top of the page.
 */
export function ParentAttentionStrip({ items, canPay }: { items: AttentionItem[]; canPay: boolean }) {
  return (
    <Suspense fallback={<Strip items={items} canPay={canPay} checkingBilling />}>
      <BillingAttention items={items} canPay={canPay} />
    </Suspense>
  )
}

async function BillingAlerts({ canPay }: { canPay: boolean }) {
  return <Strip items={await getBillingAttentionItems(canPay)} canPay={canPay} checkingBilling={false} />
}

/** Only the failed payments and expiring cards, for the billing page. Empty when there are none. */
export function ParentBillingAlerts({ canPay }: { canPay: boolean }) {
  return (
    <Suspense fallback={null}>
      <BillingAlerts canPay={canPay} />
    </Suspense>
  )
}
