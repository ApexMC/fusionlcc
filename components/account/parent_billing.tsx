"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { CreditCard, Download, FileSpreadsheet, FileText, History, LoaderCircle, Plus, Printer, ReceiptText, RefreshCw } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useToast } from "@/components/ui/toast"
import { BillingPaymentForm } from "@/components/account/billing_payment_form"
import { ParentCreditHistory } from "@/components/account/parent_credit_history"
import { LoadingRegion } from "@/components/account/skeletons"
import { formatBillingMoney, isEndedSubscription } from "@/lib/account/customer-billing-types"
import type { BillingCreditPage, BillingInvoice, BillingInvoiceDetail, BillingInvoicePage, BillingSubscription, CustomerBillingData } from "@/lib/account/customer-billing-types"
import { getDateKeyInTimeZone, organizationTimeZone } from "@/lib/date_keys"

async function billingRequest<T>(query = "", body?: Record<string, string>): Promise<T> {
  const response = await fetch(`/api/account/billing${query}`, {
    method: body ? "POST" : "GET", cache: "no-store",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? "Billing is unavailable. Please try again.")
  return data as T
}

function date(value: number | null) {
  return value ? new Intl.DateTimeFormat("en-US", { timeZone: organizationTimeZone, month: "short", day: "numeric", year: "numeric" }).format(new Date(value * 1000)) : "Not available"
}

function BillingStatus({ status }: { status: string }) {
  const variant = ["active", "trialing", "paid"].includes(status) ? "success" :
    ["past_due", "unpaid", "uncollectible", "incomplete"].includes(status) ? "warning" : "outline"
  return <Badge variant={variant} className="w-fit capitalize">{status.replaceAll("_", " ")}</Badge>
}

// Older invoices stay behind a button so the page stays short.
const recentInvoiceCount = 5
const billingSectionIds = ["payment-methods", "invoices", "credit-balance"]

type Confirmation = {
  title: string
  description: string
  label: string
  body: Record<string, string>
}

export function ParentBilling() {
  const [data, setData] = React.useState<CustomerBillingData | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [history, setHistory] = React.useState(false)
  const [confirmation, setConfirmation] = React.useState<Confirmation | null>(null)
  const [invoice, setInvoice] = React.useState<BillingInvoiceDetail | null>(null)
  const [cardSetup, setCardSetup] = React.useState<{ clientSecret: string; publishableKey: string; stripeAccount: string; label: string } | null>(null)
  const [invoicesLoaded, setInvoicesLoaded] = React.useState(false)
  const [invoicesPending, setInvoicesPending] = React.useState(true)
  const [showAllInvoices, setShowAllInvoices] = React.useState(false)
  const [creditsLoaded, setCreditsLoaded] = React.useState(false)
  const { toast } = useToast()
  const router = useRouter()

  // The summary loads first, then invoices. Credit history loads when opened.
  // All of them stay in sync on refresh.
  const loadHistory = React.useCallback(async (kind: "invoices" | "credits", customers: CustomerBillingData["customers"]) => {
    const pages = await Promise.all(customers.map(customer => kind === "invoices"
      ? billingRequest<BillingInvoicePage>(`?customerId=${encodeURIComponent(customer.id)}`)
      : billingRequest<BillingCreditPage>(`?history=credits&customerId=${encodeURIComponent(customer.id)}`)))
    setData(current => current ? kind === "invoices"
      ? { ...current, invoicePages: pages as BillingInvoicePage[] }
      : { ...current, creditPages: pages as BillingCreditPage[] } : current)
    if (kind === "invoices") setInvoicesLoaded(true)
    else setCreditsLoaded(true)
  }, [])

  const load = React.useCallback(async () => {
    setLoading(true)
    setInvoicesPending(true)
    setError(null)
    // The alerts and next payment above this section come from the server.
    router.refresh()
    try {
      const summary = await billingRequest<CustomerBillingData>()
      // Keep the current history on screen until the new pages arrive.
      setData(current => ({ ...summary, invoicePages: current?.invoicePages ?? [], creditPages: current?.creditPages ?? [] }))
      await Promise.all([
        // Before the first successful load, the invoice card shows its own error.
        loadHistory("invoices", summary.customers).catch(err => { if (invoicesLoaded) throw err }),
        creditsLoaded ? loadHistory("credits", summary.customers) : null,
      ])
    }
    catch (err) { setError(err instanceof Error ? err.message : "Billing could not be loaded.") }
    finally {
      setLoading(false)
      setInvoicesPending(false)
    }
  }, [creditsLoaded, invoicesLoaded, loadHistory, router])

  async function openHistory(kind: "invoices" | "credits") {
    if (!data || busy) return
    setBusy(`history:${kind}`)
    try { await loadHistory(kind, data.customers) }
    catch (err) { showError(err) }
    finally { setBusy(null) }
  }
  React.useEffect(() => {
    let disposed = false
    void (async () => {
      let summary: CustomerBillingData
      try {
        summary = await billingRequest<CustomerBillingData>()
        if (disposed) return
        setData(summary)
      } catch (err) {
        if (!disposed) setError(err instanceof Error ? err.message : "Billing could not be loaded.")
        return
      } finally {
        if (!disposed) setLoading(false)
      }
      // If this fails, the invoice card offers a button to try again.
      await loadHistory("invoices", summary.customers).catch(() => undefined)
      if (!disposed) setInvoicesPending(false)
    })()
    return () => { disposed = true }
  }, [loadHistory])

  // Links such as #credit-balance arrive before these cards exist, so scroll
  // once everything that can move them has loaded.
  const settled = Boolean(data) && !invoicesPending
  const followedLink = React.useRef(false)
  React.useEffect(() => {
    if (!settled || followedLink.current) return
    followedLink.current = true
    const id = window.location.hash.slice(1)
    if (billingSectionIds.includes(id)) document.getElementById(id)?.scrollIntoView({ block: "start" })
  }, [settled])

  function showError(err: unknown) {
    toast({ title: "Billing could not be updated", description: err instanceof Error ? err.message : "Please try again.", variant: "error" })
  }

  async function confirm() {
    if (!confirmation || busy) return
    setBusy("confirm")
    try {
      await billingRequest("", confirmation.body)
      setConfirmation(null)
      toast({ title: "Billing updated", description: "Your latest billing information is shown below.", variant: "success" })
      await load()
    } catch (err) { showError(err); await load() }
    finally { setBusy(null) }
  }

  async function viewInvoice(record: Pick<BillingInvoice, "id">) {
    setBusy(record.id)
    try { setInvoice(await billingRequest<BillingInvoiceDetail>(`?invoiceId=${encodeURIComponent(record.id)}`)) }
    catch (err) { showError(err) }
    finally { setBusy(null) }
  }

  async function moreInvoices(page: BillingInvoicePage) {
    if (!page.nextCursor) return
    setBusy(page.customerId)
    try {
      const next = await billingRequest<BillingInvoicePage>(`?customerId=${encodeURIComponent(page.customerId)}&cursor=${encodeURIComponent(page.nextCursor)}`)
      setData(current => current ? { ...current, invoicePages: current.invoicePages.map(previous => previous.customerId === page.customerId ?
        { ...next, invoices: [...new Map([...previous.invoices, ...next.invoices].map(item => [item.id, item])).values()] } : previous) } : current)
    } catch (err) { showError(err) }
    finally { setBusy(null) }
  }

  async function moreCredits(page: BillingCreditPage) {
    if (!page.nextCursor) return
    setBusy(`credits:${page.customerId}`)
    try {
      const next = await billingRequest<BillingCreditPage>(`?history=credits&customerId=${encodeURIComponent(page.customerId)}&cursor=${encodeURIComponent(page.nextCursor)}`)
      setData(current => current ? { ...current, creditPages: current.creditPages.map(previous => previous.customerId === page.customerId ?
        { ...next, transactions: [...new Map([...previous.transactions, ...next.transactions].map(item => [item.id, item])).values()] } : previous) } : current)
    } catch (err) { showError(err) }
    finally { setBusy(null) }
  }

  async function addCard(customerId: string, label: string) {
    setBusy(customerId)
    try {
      const result = await billingRequest<{ clientSecret: string; publishableKey: string; stripeAccount: string }>("", { action: "setup", customerId })
      setCardSetup({ ...result, label })
    } catch (err) { showError(err) }
    finally { setBusy(null) }
  }

  function changeSubscription(subscription: BillingSubscription) {
    const keeping = subscription.cancelAtPeriodEnd
    const paired = subscription.kind === "cheer"
    setConfirmation({ title: keeping ? "Keep subscription?" : "Cancel subscription?",
      description: paired ? keeping ? "Tuition and cheer fees will continue on their existing billing dates." :
        "Both tuition and cheer fees will end at their respective paid period ends. You can undo this before they end. Outstanding invoices remain due." :
        keeping ? "Your subscription will continue on its existing billing schedule." :
          `Your subscription will end on ${date(subscription.periodEnd)}. You can undo this before it ends. Outstanding invoices remain due.`,
      label: keeping ? "Keep subscription" : paired ? "Cancel tuition & fees" : "Cancel subscription",
      body: { action: keeping ? "keep" : "cancel", subscriptionId: subscription.id } })
  }

  const subscriptions = data?.subscriptions.filter(subscription => isEndedSubscription(subscription.status) === history) ?? []
  const invoices = data?.invoicePages.flatMap(page => page.invoices).sort((a, b) => b.created - a.created) ?? []
  const visibleInvoices = showAllInvoices ? invoices : invoices.slice(0, recentInvoiceCount)
  const hiddenInvoiceCount = invoices.length - visibleInvoices.length
  const activeCount = data?.subscriptions.filter(subscription => !isEndedSubscription(subscription.status)).length ?? 0
  const canPay = data?.access.canPay ?? false
  const canManage = data?.access.canManage ?? false
  const historyCount = (data?.subscriptions.length ?? 0) - activeCount

  return (
    <section className="space-y-4" aria-labelledby="billing-title" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="billing-title" className="text-xl font-bold">Subscriptions & Payments</h2>
        <Button variant="outline" disabled={loading || Boolean(busy)} onClick={() => void load()}><RefreshCw className={loading ? "animate-spin" : ""} />Refresh billing</Button>
      </div>
      {error ? <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">{error} {data ? "The information below may be out of date." : ""}</div> : null}
      {loading && !data ? <BillingSkeleton /> : null}
      {data ? <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:grid-rows-[auto_1fr_auto] [&>*]:min-w-0">
        <Card id="payment-methods" className="@container/billing-card rounded-lg bg-white dark:bg-black scroll-mt-36">
          <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><CreditCard className="size-4" />Payment methods</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {!data.customers.length ? <Empty>Payment methods will appear after your first paid enrollment.</Empty> : null}
            {data.customers.map(customer => <div key={customer.id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0"><h3 className="text-sm font-semibold">{customer.label}</h3>{customer.email ? <p className="break-all text-xs text-muted-foreground">{customer.email}</p> : null}</div>
                {canPay ? <Button size="sm" variant="outline" disabled={Boolean(busy) || loading || Boolean(error) || !data.canAddPaymentMethod} onClick={() => void addCard(customer.id, customer.label)}><Plus />Add card</Button> : null}
              </div>
              {!customer.methods.length ? <Empty>No saved payment methods.</Empty> : null}
              {customer.methods.map(method => <div key={method.id} className="flex flex-col justify-between gap-3 rounded-lg border bg-background p-3 @lg/billing-card:flex-row @lg/billing-card:items-center">
                <div className="space-y-1"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium capitalize">{method.label}{method.last4 ? ` •••• ${method.last4}` : ""}</span>{method.isDefault ? <Badge variant="success">Default</Badge> : method.inUse ? <Badge variant="outline">Used by subscription</Badge> : null}</div>{method.expiry ? <p className="text-xs text-muted-foreground">Expires {method.expiry}</p> : null}</div>
                {canPay ? <div className="flex flex-wrap gap-2">
                  {!method.isDefault || customer.methods.some(item => item.inUse && !item.isDefault) ? <Button variant="outline" size="sm" disabled={Boolean(busy) || loading || Boolean(error)} onClick={() => setConfirmation({ title: "Change default payment method?", description: "This payment method will be used for future invoices and all current subscriptions on this billing account.", label: "Make default", body: { action: "default", customerId: customer.id, methodId: method.id } })}>Make default</Button> : null}
                  <Button variant="ghost" size="sm" disabled={method.isDefault || method.inUse || Boolean(busy) || loading || Boolean(error)} onClick={() => setConfirmation({ title: "Remove payment method?", description: "This saved payment method will be removed from your billing account.", label: "Remove payment method", body: { action: "remove", customerId: customer.id, methodId: method.id } })}>Remove</Button>
                </div> : null}
              </div>)}
            </div>)}
            {data.customers.length && !canPay ? <p className="text-sm text-muted-foreground">Your family access is view only. Ask the primary parent to update payment methods.</p> : null}
            {data.customers.length && canPay && !data.canAddPaymentMethod ? <p className="text-sm text-muted-foreground">Adding cards is not available yet. Please contact us to add a payment method.</p> : null}
            {data.customers.some(customer => customer.methods.length) ? <p className="text-xs text-muted-foreground">Set another card as default before removing a payment method used by a subscription.</p> : null}
          </CardContent>
        </Card>

        <Card id="invoices" className="@container/billing-card rounded-lg bg-white dark:bg-black scroll-mt-36 lg:row-span-2">
          <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><FileText className="size-4" />Invoice history</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {!invoicesLoaded && !data.historyLoaded ? invoicesPending ? <LoadingRegion label="Loading invoices…" className="space-y-3">
              {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-20 w-full rounded-lg" />)}
            </LoadingRegion> : <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              <p>Your invoices could not be loaded.</p>
              <Button size="sm" variant="outline" disabled={Boolean(busy) || loading} onClick={() => void openHistory("invoices")}>{busy === "history:invoices" ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}Try again</Button>
            </div> : !invoices.length ? <Empty>No invoices yet.</Empty> : null}
            {visibleInvoices.map(record => <div key={record.id} className="flex flex-col justify-between gap-3 rounded-lg border bg-background p-4 @lg/billing-card:flex-row @lg/billing-card:items-center">
              <div className="space-y-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">{record.number ?? "Draft invoice"}</h3><BillingStatus status={record.status} /></div><p className="text-xs text-muted-foreground">{date(record.created)}{data.customers.length > 1 ? ` · ${data.customers.find(customer => customer.id === record.customerId)?.label}` : ""}</p><p className="text-sm font-medium">{formatBillingMoney(record.total, record.currency)}{record.amountRemaining > 0 ? <span className="ml-2 font-normal text-amber-700 dark:text-amber-300">{formatBillingMoney(record.amountRemaining, record.currency)} remaining</span> : null}</p></div>
              <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void viewInvoice(record)}>{busy === record.id ? <LoaderCircle className="animate-spin" /> : <FileText />}View breakdown</Button>{record.pdfUrl ? <Button asChild variant="ghost" size="sm"><a href={record.pdfUrl} target="_blank" rel="noopener noreferrer"><Download />PDF</a></Button> : null}</div>
            </div>)}
            {hiddenInvoiceCount > 0 ? <Button variant="outline" size="sm" onClick={() => setShowAllInvoices(true)}>Show {hiddenInvoiceCount} more</Button> : data.invoicePages.filter(page => page.nextCursor).map(page => <Button key={page.customerId} variant="outline" size="sm" disabled={Boolean(busy) || loading} onClick={() => void moreInvoices(page)}>{busy === page.customerId ? <LoaderCircle className="animate-spin" /> : null}Load older invoices{data.customers.length > 1 ? ` · ${data.customers.find(customer => customer.id === page.customerId)?.label}` : ""}</Button>)}
          </CardContent>
        </Card>

        <Card className="@container/billing-card rounded-lg bg-white dark:bg-black">
          <CardHeader className="flex flex-wrap items-center justify-between gap-3 sm:flex-row">
            <CardTitle className="text-lg">Subscriptions</CardTitle>
            <div className="flex gap-1 rounded-lg border p-1" aria-label="Subscription view">
              <Button size="sm" variant={history ? "ghost" : "secondary"} aria-pressed={!history} onClick={() => setHistory(false)}>Current ({activeCount})</Button>
              <Button size="sm" variant={history ? "secondary" : "ghost"} aria-pressed={history} onClick={() => setHistory(true)}>Cancelled ({historyCount})</Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {!subscriptions.length ? <Empty>{history ? "No cancelled subscriptions." : "No subscriptions yet. Approved enrollments can be paid from the Family page."}</Empty> : null}
            {subscriptions.map(subscription => <div key={subscription.id} className="rounded-lg border bg-background p-4">
              <div className="flex flex-col justify-between gap-3 @lg/billing-card:flex-row">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{subscription.name}</h3><BillingStatus status={subscription.status} />{subscription.role ? <Badge variant="secondary" className="capitalize">{subscription.role}</Badge> : null}</div>
                  {subscription.athleteName ? <p className="text-sm text-muted-foreground">{subscription.athleteName}</p> : null}
                  {subscription.items.map((item, index) => <p key={index} className="text-sm">{item.amount === null ? "Variable pricing" : formatBillingMoney(item.amount * item.quantity, subscription.currency)}{item.interval ? ` / ${item.intervalCount > 1 ? `${item.intervalCount} ${item.interval}s` : item.interval}` : ""}{item.quantity > 1 ? ` · ${item.quantity} units` : ""}</p>)}
                  <p className="text-xs text-muted-foreground">{history ? `Ended ${date(subscription.endedAt)}` : subscription.cancelAt ? `Ends ${date(subscription.cancelAt)}` : subscription.cancelAtPeriodEnd ? `Ends ${date(subscription.periodEnd)}` : `Current period: ${date(subscription.periodStart)} – ${date(subscription.periodEnd)}`}</p>
                  {subscription.cancelAtPeriodEnd ? <p className="text-sm text-amber-700 dark:text-amber-300">Cancellation scheduled</p> : null}
                  {subscription.paymentMethodId ? <p className="text-xs text-muted-foreground">Payment method: {paymentMethodLabel(data, subscription)}</p> : null}
                </div>
                {!history && subscription.canManage && canManage ? <Button size="sm" variant="outline" disabled={Boolean(busy) || loading || Boolean(error)} onClick={() => changeSubscription(subscription)}>{subscription.cancelAtPeriodEnd ? "Keep subscription" : subscription.kind === "cheer" ? "Cancel tuition & fees" : "Cancel subscription"}</Button> : null}
              </div>
              {!history && !subscription.canManage ? <p className="mt-2 text-xs text-muted-foreground">Contact us to make changes to this subscription.</p> : null}
              {!history && subscription.canManage && !canManage ? <p className="mt-2 text-xs text-muted-foreground">Ask the primary parent to change this subscription.</p> : null}
            </div>)}
            {subscriptions.some(subscription => subscription.kind === "cheer") ? <p className="text-xs text-muted-foreground">Cheer tuition and fees are billed separately. Cancelling a cheer enrollment applies to both subscriptions at their respective period ends.</p> : null}
            {!history && subscriptions.length ? <p className="text-xs text-muted-foreground">Listed prices are before any discounts, credits, or taxes. Your invoices show the amounts charged.</p> : null}
          </CardContent>
        </Card>

        <ParentCreditHistory customers={data.customers} pages={data.creditPages} historyLoaded={creditsLoaded || data.historyLoaded} disabled={Boolean(busy) || loading || Boolean(error)} busy={busy} onLoadHistory={() => void openHistory("credits")} onMore={page => void moreCredits(page)} onInvoice={id => void viewInvoice({ id })} />
        {data.customers.length ? <YearEndStatement /> : null}
      </div> : null}

      <Dialog open={Boolean(confirmation)} onOpenChange={open => { if (!open && !busy) setConfirmation(null) }}>
        <DialogContent><DialogHeader><DialogTitle>{confirmation?.title}</DialogTitle><DialogDescription>{confirmation?.description}</DialogDescription></DialogHeader>
          <DialogFooter><Button variant="outline" disabled={Boolean(busy)} onClick={() => setConfirmation(null)}>Go back</Button><Button variant={confirmation?.body.action === "cancel" ? "destructive" : "default"} disabled={Boolean(busy)} onClick={() => void confirm()}>{busy === "confirm" ? <LoaderCircle className="animate-spin" /> : null}{confirmation?.label}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(invoice)} onOpenChange={open => { if (!open) setInvoice(null) }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>Invoice {invoice?.number ?? "breakdown"}</DialogTitle><DialogDescription>{invoice ? `Issued ${date(invoice.created)}${invoice.dueDate ? ` · Due ${date(invoice.dueDate)}` : ""}` : ""}</DialogDescription></DialogHeader>
          {invoice ? <>
            <BillingStatus status={invoice.status} />
            <div className="divide-y rounded-lg border px-3">{invoice.lines.map(line => <div key={line.id} className="flex justify-between gap-4 py-3 text-sm"><div><p>{line.description}</p><p className="mt-1 text-xs text-muted-foreground">{date(line.periodStart)} – {date(line.periodEnd)}{line.quantity && line.quantity > 1 ? ` · Quantity ${line.quantity}` : ""}</p></div><span className="shrink-0 font-medium">{formatBillingMoney(line.amount, invoice.currency)}</span></div>)}</div>
            <dl className="space-y-2 text-sm"><Amount label="Subtotal" amount={invoice.subtotal} currency={invoice.currency} />{invoice.discount ? <Amount label="Discounts" amount={-invoice.discount} currency={invoice.currency} /> : null}{invoice.tax ? <Amount label="Tax" amount={invoice.tax} currency={invoice.currency} /> : null}<Amount label="Invoice total" amount={invoice.total} currency={invoice.currency} />{invoice.startingBalance ? <Amount label={invoice.startingBalance < 0 ? "Account credit" : "Previous balance"} amount={invoice.startingBalance} currency={invoice.currency} /> : null}{invoice.creditNotes ? <Amount label="Credit notes" amount={-invoice.creditNotes} currency={invoice.currency} /> : null}<Amount label="Amount paid" amount={invoice.amountPaid} currency={invoice.currency} /><div className="border-t pt-2 font-semibold"><Amount label="Amount remaining" amount={invoice.amountRemaining} currency={invoice.currency} /></div></dl>
            <DialogFooter>{invoice.pdfUrl ? <Button asChild variant="outline"><a href={invoice.pdfUrl} target="_blank" rel="noopener noreferrer"><Download />Download PDF</a></Button> : null}{invoice.paymentUrl && canPay ? <Button asChild><a href={invoice.paymentUrl} target="_blank" rel="noopener noreferrer">Pay outstanding invoice</a></Button> : null}</DialogFooter>
          </> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(cardSetup)} onOpenChange={open => { if (!open) setCardSetup(null) }}>
        <DialogContent className="top-24 flex max-h-[calc(100dvh-7rem)] translate-y-0 flex-col overflow-hidden sm:max-w-lg">
          <DialogHeader className="shrink-0"><DialogTitle>Add a payment card</DialogTitle><DialogDescription>{cardSetup?.label}</DialogDescription></DialogHeader>
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            {cardSetup ? <BillingPaymentForm clientSecret={cardSetup.clientSecret} publishableKey={cardSetup.publishableKey} stripeAccount={cardSetup.stripeAccount} onSaved={async () => { setCardSetup(null); toast({ title: "Card saved", description: "Choose Make default to use this card for your subscriptions.", variant: "success" }); await load() }} /> : null}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{children}</div>
}

function Amount({ label, amount, currency }: { label: string; amount: number; currency: string }) {
  return <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd>{formatBillingMoney(amount, currency)}</dd></div>
}

function paymentMethodLabel(data: CustomerBillingData, subscription: BillingSubscription) {
  const method = data.customers.find(customer => customer.id === subscription.customerId)?.methods.find(item => item.id === subscription.paymentMethodId)
  return method ? `${method.label}${method.last4 ? ` •••• ${method.last4}` : ""}` : "Saved payment method"
}

function YearEndStatement() {
  const currentYear = Number(getDateKeyInTimeZone().slice(0, 4))
  const years = Array.from({ length: Math.min(4, currentYear - 2023) }, (_, index) => currentYear - index)
  const [year, setYear] = React.useState(years[1] ?? currentYear)
  const href = (format: "csv" | "html") => `/api/account/billing/statement?year=${year}&format=${format}`

  return <Card className="rounded-lg bg-white dark:bg-black">
    <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="space-y-1">
        <CardTitle className="flex items-center gap-2 text-lg"><ReceiptText className="size-4" />Year-end payment statement</CardTitle>
        <p className="text-sm text-muted-foreground">Payments made during the year, totaled per athlete, for taxes or an FSA claim.</p>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Year</span>
        <select className="h-8 rounded-lg border border-input bg-background px-2 text-sm" value={year} onChange={event => setYear(Number(event.target.value))}>
          {years.map(option => <option key={option} value={option}>{option}{option === currentYear ? " (to date)" : ""}</option>)}
        </select>
      </label>
    </CardHeader>
    <CardContent className="flex flex-wrap gap-2">
      <Button asChild variant="outline" size="sm"><a href={href("html")} target="_blank" rel="noopener noreferrer"><Printer />Printable statement (PDF)</a></Button>
      <Button asChild variant="outline" size="sm"><a href={href("csv")} download><FileSpreadsheet />Download CSV</a></Button>
    </CardContent>
  </Card>
}

/** The four billing cards before Stripe answers, with their real titles. */
export function BillingSkeleton() {
  const cards = [
    { title: "Payment methods", icon: CreditCard },
    { title: "Invoice history", icon: FileText },
    { title: "Subscriptions", icon: null },
    { title: "Credit balance & history", icon: History },
  ]

  return (
    <LoadingRegion label="Loading billing information…" className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2 [&>*]:min-w-0">
      {cards.map(({ title, icon: Icon }) => (
        <Card key={title} className="rounded-lg bg-white dark:bg-black">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-lg">{Icon ? <Icon className="size-4" /> : null}{title}</CardTitle>
            {Icon ? null : <Skeleton className="h-9 w-48 rounded-lg" />}
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: 2 }, (_, index) => (
              <div key={index} className="flex items-center justify-between gap-3 rounded-lg border bg-background p-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                  <Skeleton className="h-3 w-40" />
                </div>
                <Skeleton className="h-7 w-24 rounded-lg" />
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </LoadingRegion>
  )
}
