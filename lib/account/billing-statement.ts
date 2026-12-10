import "server-only"

import type Stripe from "stripe"

import { BillingError, type BillingContext } from "@/lib/account/customer-billing"
import { formatBillingMoney } from "@/lib/account/customer-billing-types"
import { serializeCsv } from "@/lib/account/reporting"
import { getStripe } from "@/lib/stripe/server"
import { getDateKeyInTimeZone, getDateKeyStartInTimeZone, organizationTimeZone } from "@/lib/date_keys"

export type StatementRow = {
  paidOn: string
  invoiceNumber: string
  athleteName: string
  description: string
  lineAmount: number
  amountPaid: number
  currency: string
}

export type BillingStatement = {
  year: number
  rows: StatementRow[]
  totalsByAthlete: { athleteName: string; currency: string; amountPaid: number }[]
  totalPaid: { currency: string; amount: number }[]
  generatedOn: string
}

const familyLabel = "Family account"

function stripeId(value: string | { id: string } | null | undefined) {
  return typeof value === "string" ? value : value?.id ?? null
}

function lineSubscriptionId(line: Stripe.InvoiceLineItem) {
  return line.parent?.subscription_item_details?.subscription ?? stripeId(line.subscription)
}

function invoiceSubscriptionId(invoice: Stripe.Invoice) {
  return stripeId(invoice.parent?.subscription_details?.subscription)
}

function athleteForSubscription(context: BillingContext, subscriptionId: string | null) {
  if (!subscriptionId) return null
  return context.links.find((link) => link.subscriptionIds.includes(subscriptionId))?.athleteName ?? null
}

/** Splits what was paid on an invoice across its charge lines by their share. */
function allocate(amountPaid: number, lineAmounts: number[]) {
  const positive = lineAmounts.map((amount) => Math.max(amount, 0))
  const total = positive.reduce((sum, amount) => sum + amount, 0)
  if (!total) return lineAmounts.map((_, index) => (index === 0 ? amountPaid : 0))
  const shares = positive.map((amount) => Math.floor((amountPaid * amount) / total))
  let remainder = amountPaid - shares.reduce((sum, amount) => sum + amount, 0)
  for (let index = 0; remainder > 0 && index < shares.length; index += 1) {
    if (positive[index] > 0) {
      shares[index] += 1
      remainder -= 1
    }
  }
  return shares
}

export function parseStatementYear(value: string | null, today = getDateKeyInTimeZone()) {
  const currentYear = Number(today.slice(0, 4))
  const year = value ? Number(value) : currentYear
  if (!Number.isInteger(year) || year < 2020 || year > currentYear) {
    throw new BillingError("Choose a statement year.")
  }
  return year
}

async function invoiceLines(invoice: Stripe.Invoice) {
  if (!invoice.lines.has_more) return invoice.lines.data
  const lines: Stripe.InvoiceLineItem[] = []
  for await (const line of getStripe().invoices.listLineItems(invoice.id, { limit: 100 })) lines.push(line)
  return lines
}

/** Rows for an amount split across an invoice's lines by their share. */
function invoiceRows(
  context: BillingContext,
  invoice: Stripe.Invoice,
  lines: Stripe.InvoiceLineItem[],
  amount: number,
  dateKey: string,
  describe: (description: string) => string
): StatementRow[] {
  const shares = allocate(amount, lines.map((line) => line.amount))
  const invoiceAthlete = athleteForSubscription(context, invoiceSubscriptionId(invoice))
  return (lines.length ? lines : [null]).map((line, index) => ({
    paidOn: dateKey,
    invoiceNumber: invoice.number ?? invoice.id,
    athleteName: (line ? athleteForSubscription(context, lineSubscriptionId(line)) : null) ?? invoiceAthlete ?? familyLabel,
    description: describe(line?.description ?? "Payment"),
    lineAmount: line?.amount ?? invoice.total,
    amountPaid: line ? shares[index] : amount,
    currency: invoice.currency,
  }))
}

export async function getBillingStatement(context: BillingContext, year: number): Promise<BillingStatement> {
  const stripe = getStripe()
  const yearStart = getDateKeyStartInTimeZone(`${year}-01-01`)!
  const yearEnd = getDateKeyStartInTimeZone(`${year + 1}-01-01`)!
  const yearStartSeconds = Math.floor(yearStart.getTime() / 1000)
  const yearEndSeconds = Math.floor(yearEnd.getTime() / 1000)
  // Invoices are listed by creation; one created in late December may be paid in January.
  const listFrom = yearStartSeconds - 45 * 24 * 60 * 60
  const rows: StatementRow[] = []
  const invoicesById = new Map<string, { invoice: Stripe.Invoice; lines: Stripe.InvoiceLineItem[] }>()

  for (const customerId of context.customerIds) {
    for await (const invoice of stripe.invoices.list({
      customer: customerId,
      status: "paid",
      created: { gte: listFrom, lt: Math.floor(yearEnd.getTime() / 1000) },
      limit: 100,
    })) {
      const paidAt = invoice.status_transitions.paid_at
      if (!paidAt || paidAt * 1000 < yearStart.getTime() || paidAt * 1000 >= yearEnd.getTime()) continue
      if (invoice.amount_paid <= 0) continue

      const lines = await invoiceLines(invoice)
      invoicesById.set(invoice.id, { invoice, lines })
      rows.push(...invoiceRows(context, invoice, lines, invoice.amount_paid,
        getDateKeyInTimeZone(new Date(paidAt * 1000)), (description) => description))
    }
  }

  // Money returned to the family is subtracted in the year it was refunded,
  // including refunds of invoices paid in an earlier year. Credit notes that
  // only add account credit are not refunds: that credit lowers later payments.
  const familyCustomers = new Set(context.customerIds)
  for await (const refund of stripe.refunds.list({
    created: { gte: yearStartSeconds, lt: yearEndSeconds },
    limit: 100,
    expand: ["data.charge", "data.payment_intent"],
  })) {
    if (refund.status !== "succeeded" || refund.amount <= 0) continue
    const charge = refund.charge && typeof refund.charge === "object" ? refund.charge : null
    const paymentIntent = refund.payment_intent && typeof refund.payment_intent === "object" ? refund.payment_intent : null
    const customerId = stripeId(charge?.customer) ?? stripeId(paymentIntent?.customer)
    if (!customerId || !familyCustomers.has(customerId)) continue

    const refundedOn = getDateKeyInTimeZone(new Date(refund.created * 1000))
    const paymentIntentId = paymentIntent?.id ?? stripeId(charge?.payment_intent)
    let source: { invoice: Stripe.Invoice; lines: Stripe.InvoiceLineItem[] } | null = null

    if (paymentIntentId) {
      const payments = await stripe.invoicePayments.list({
        payment: { type: "payment_intent", payment_intent: paymentIntentId },
        limit: 1,
      })
      const invoiceId = stripeId(payments.data[0]?.invoice)
      if (invoiceId) {
        source = invoicesById.get(invoiceId) ?? null
        if (!source) {
          const invoice = await stripe.invoices.retrieve(invoiceId)
          source = { invoice, lines: await invoiceLines(invoice) }
          invoicesById.set(invoiceId, source)
        }
      }
    }

    if (source) {
      rows.push(...invoiceRows(context, source.invoice, source.lines, refund.amount, refundedOn, (description) => `Refund: ${description}`)
        .map((row) => ({ ...row, amountPaid: -row.amountPaid })))
    } else {
      rows.push({
        paidOn: refundedOn,
        invoiceNumber: refund.id,
        athleteName: familyLabel,
        description: "Refund",
        lineAmount: -refund.amount,
        amountPaid: -refund.amount,
        currency: refund.currency,
      })
    }
  }

  rows.sort((first, second) =>
    first.paidOn.localeCompare(second.paidOn) ||
    first.invoiceNumber.localeCompare(second.invoiceNumber) ||
    first.athleteName.localeCompare(second.athleteName)
  )

  const byAthlete = new Map<string, { athleteName: string; currency: string; amountPaid: number }>()
  const byCurrency = new Map<string, number>()
  for (const row of rows) {
    const key = `${row.athleteName}\u0000${row.currency}`
    const entry = byAthlete.get(key) ?? { athleteName: row.athleteName, currency: row.currency, amountPaid: 0 }
    entry.amountPaid += row.amountPaid
    byAthlete.set(key, entry)
    byCurrency.set(row.currency, (byCurrency.get(row.currency) ?? 0) + row.amountPaid)
  }

  return {
    year,
    rows,
    totalsByAthlete: [...byAthlete.values()].sort((first, second) => first.athleteName.localeCompare(second.athleteName)),
    totalPaid: [...byCurrency].map(([currency, amount]) => ({ currency, amount })),
    generatedOn: getDateKeyInTimeZone(),
  }
}

function money(amount: number) {
  return (amount / 100).toFixed(2)
}

export function statementToCsv(statement: BillingStatement) {
  return serializeCsv([
    ...statement.rows.map((row) => ({
      Date: row.paidOn,
      Invoice: row.invoiceNumber,
      Athlete: row.athleteName,
      Description: row.description,
      "Line amount": money(row.lineAmount),
      "Amount paid": money(row.amountPaid),
      Currency: row.currency.toUpperCase(),
    })),
    ...statement.totalsByAthlete.map((total) => ({
      Date: "",
      Invoice: "",
      Athlete: total.athleteName,
      Description: `Total paid in ${statement.year}, less refunds`,
      "Line amount": "",
      "Amount paid": money(total.amountPaid),
      Currency: total.currency.toUpperCase(),
    })),
  ])
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!)
}

function formatDate(dateKey: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${dateKey}T00:00:00Z`))
}

/** A self-contained printable page; families use the browser's Save as PDF. */
export function statementToHtml(statement: BillingStatement, familyName: string) {
  const rows = statement.rows.map((row) => `<tr><td>${formatDate(row.paidOn)}</td><td>${escapeHtml(row.invoiceNumber)}</td><td>${escapeHtml(row.athleteName)}</td><td>${escapeHtml(row.description)}</td><td class="num">${formatBillingMoney(row.amountPaid, row.currency)}</td></tr>`).join("")
  const totals = statement.totalsByAthlete.map((total) => `<tr><td>${escapeHtml(total.athleteName)}</td><td class="num">${formatBillingMoney(total.amountPaid, total.currency)}</td></tr>`).join("")
  const grand = statement.totalPaid.map((total) => formatBillingMoney(total.amount, total.currency)).join(" + ") || formatBillingMoney(0, "usd")

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${statement.year} payment statement · Fusion LCC</title>
<style>
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;margin:2rem auto;max-width:860px;padding:0 1rem;line-height:1.45}
h1{font-size:1.5rem;margin:0}h2{font-size:1.05rem;margin:2rem 0 .5rem}p{margin:.25rem 0;color:#444}
table{width:100%;border-collapse:collapse;font-size:.9rem}th,td{text-align:left;padding:.45rem .5rem;border-bottom:1px solid #ddd;vertical-align:top}
th{background:#f4f4f5;font-weight:600}.num{text-align:right;white-space:nowrap}.total td{font-weight:700;border-top:2px solid #111}
.actions{margin:1.5rem 0}button{font:inherit;padding:.5rem 1rem;border-radius:.5rem;border:1px solid #111;background:#111;color:#fff;cursor:pointer}
@media print{.actions{display:none}body{margin:0}}
</style></head><body>
<h1>Payment statement for ${statement.year}</h1>
<p>Fusion LCC · ${escapeHtml(familyName)}</p>
<p>Payments received, less refunds, January 1 – December 31, ${statement.year} (${organizationTimeZone.replace("_", " ")} time). Generated ${formatDate(statement.generatedOn)}.</p>
<div class="actions"><button type="button" onclick="window.print()">Print or save as PDF</button></div>
<h2>Totals by athlete</h2>
<table><thead><tr><th>Athlete</th><th class="num">Amount paid</th></tr></thead><tbody>${totals || '<tr><td colspan="2">No payments in this year.</td></tr>'}
<tr class="total"><td>Total paid</td><td class="num">${grand}</td></tr></tbody></table>
<h2>Payments and refunds</h2>
<table><thead><tr><th>Date</th><th>Invoice</th><th>Athlete</th><th>Description</th><th class="num">Amount paid</th></tr></thead>
<tbody>${rows || '<tr><td colspan="5">No payments in this year.</td></tr>'}</tbody></table>
<p style="margin-top:1.5rem;font-size:.8rem">Amounts reflect what was charged after discounts and account credits. Refunds are subtracted in the year they were issued. When an invoice covers more than one athlete, its payment or refund is divided in proportion to each athlete's charges.</p>
</body></html>`
}
