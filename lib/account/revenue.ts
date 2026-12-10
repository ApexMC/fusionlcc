import "server-only"

import { unstable_cache } from "next/cache"
import type Stripe from "stripe"

import { deductEstimatedRecurringRevenueFees } from "@/lib/account/data/metrics"
import { getStripe } from "@/lib/stripe/server"
import { getDateKeyInTimeZone, getDateKeyStartInTimeZone, shiftDateKey } from "@/lib/date_keys"

export const stripeRevenueCacheTag = "stripe-revenue"


export type RecurringRevenueEstimate = {
  /** List price per month across billing subscriptions, after quantities. */
  grossMonthlyCents: number
  /** After coupons and multi-athlete discounts currently applied in Stripe. */
  discountedMonthlyCents: number
  /** After estimated Stripe and platform fees. */
  netMonthlyCents: number
  subscriptionCount: number
  pastDueCount: number
  /** Subscriptions billed in another currency are left out of the totals. */
  skippedCount: number
  currency: string
  generatedAt: string
}

function monthlyFactor(recurring: Stripe.Price.Recurring | null) {
  if (!recurring) return 0
  const count = recurring.interval_count || 1
  switch (recurring.interval) {
    case "month": return 1 / count
    case "year": return 1 / (12 * count)
    case "week": return 52 / (12 * count)
    case "day": return 365 / (12 * count)
    default: return 0
  }
}

function activeCoupons(discounts: Array<string | Stripe.Discount> | null | undefined, now: number) {
  return (discounts ?? []).flatMap((discount) => {
    if (typeof discount === "string") return []
    if (discount.end && discount.end * 1000 <= now) return []
    const coupon = discount.source?.coupon
    return coupon && typeof coupon === "object" ? [coupon] : []
  })
}

function applyCoupons(amount: number, coupons: Stripe.Coupon[], factor: number, currency: string) {
  let result = amount
  for (const coupon of coupons) {
    if (coupon.percent_off) result *= 1 - coupon.percent_off / 100
    else if (coupon.amount_off && coupon.currency === currency) result -= coupon.amount_off * factor
  }
  return Math.max(0, result)
}

/**
 * Monthly recurring revenue from the subscriptions Stripe is actually billing,
 * using each item's price, quantity, and the discounts on the subscription
 * and its items. It is an estimate: taxes, credits, and one-off invoice items
 * are not included.
 */
async function computeRecurringRevenue(currency = "usd"): Promise<RecurringRevenueEstimate> {
  const stripe = getStripe()
  const now = Date.now()
  let gross = 0
  let discounted = 0
  let subscriptionCount = 0
  let pastDueCount = 0
  let skippedCount = 0
  let chargeCount = 0

  for (const status of ["active", "past_due"] as const) {
    for await (const subscription of stripe.subscriptions.list({
      status,
      limit: 100,
      expand: ["data.discounts", "data.items.data.discounts"],
    })) {
      if (subscription.currency !== currency) {
        skippedCount += 1
        continue
      }

      let subscriptionGross = 0
      let itemsDiscounted = 0

      // Item discounts apply to their own item.
      for (const item of subscription.items.data) {
        const factor = monthlyFactor(item.price.recurring)
        const listAmount = (item.price.unit_amount ?? 0) * (item.quantity ?? 1) * factor
        subscriptionGross += listAmount
        itemsDiscounted += applyCoupons(listAmount, activeCoupons(item.discounts, now), factor, currency)
      }

      // Subscription discounts apply once to the subscription's subtotal, so a
      // fixed-amount coupon is not subtracted once per item. Items on one
      // subscription share a billing interval.
      const subscriptionFactor = monthlyFactor(
        subscription.items.data.find((item) => item.price.recurring)?.price.recurring ?? null
      )
      const subscriptionDiscounted = applyCoupons(
        itemsDiscounted,
        activeCoupons(subscription.discounts, now),
        subscriptionFactor,
        currency
      )

      if (subscriptionGross <= 0) continue
      subscriptionCount += 1
      if (status === "past_due") pastDueCount += 1
      gross += subscriptionGross
      discounted += subscriptionDiscounted
      chargeCount += 1
    }
  }

  const discountedMonthlyCents = Math.round(discounted)

  return {
    grossMonthlyCents: Math.round(gross),
    discountedMonthlyCents,
    netMonthlyCents: deductEstimatedRecurringRevenueFees(discountedMonthlyCents, chargeCount),
    subscriptionCount,
    pastDueCount,
    skippedCount,
    currency,
    generatedAt: new Date(now).toISOString(),
  }
}

export const getRecurringRevenueEstimate = unstable_cache(
  computeRecurringRevenue,
  ["stripe-recurring-revenue-v1"],
  { tags: [stripeRevenueCacheTag], revalidate: 15 * 60 }
)

export type CollectedRevenueMonth = {
  month: string
  label: string
  collected: number
  refunded: number
  net: number
}

function monthKeyFromSeconds(seconds: number) {
  return getDateKeyInTimeZone(new Date(seconds * 1000)).slice(0, 7)
}

function monthLabel(monthKey: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" })
    .format(new Date(`${monthKey}-01T00:00:00Z`))
}

/**
 * What families actually paid each month (paid invoices) and what was
 * refunded, from Stripe, in the organization's time zone.
 */
async function computeCollectedRevenue(months = 12, currency = "usd") {
  const stripe = getStripe()
  const today = getDateKeyInTimeZone()
  const firstMonth = shiftDateKey(`${today.slice(0, 7)}-01`, 0)
  const monthKeys: string[] = []
  const cursor = new Date(`${firstMonth}T00:00:00Z`)
  for (let index = months - 1; index >= 0; index -= 1) {
    const date = new Date(cursor)
    date.setUTCMonth(cursor.getUTCMonth() - index)
    monthKeys.push(date.toISOString().slice(0, 7))
  }
  const start = getDateKeyStartInTimeZone(`${monthKeys[0]}-01`)!
  const since = Math.floor(start.getTime() / 1000)
  const totals = new Map(monthKeys.map((key) => [key, { collected: 0, refunded: 0 }]))

  // Paid invoices may have been created before the window; list by creation
  // with a margin and bucket by the paid date.
  for await (const invoice of stripe.invoices.list({
    status: "paid",
    created: { gte: since - 45 * 24 * 60 * 60 },
    limit: 100,
  })) {
    const paidAt = invoice.status_transitions.paid_at
    if (!paidAt || paidAt < since || invoice.currency !== currency) continue
    const bucket = totals.get(monthKeyFromSeconds(paidAt))
    if (bucket) bucket.collected += invoice.amount_paid
  }

  for await (const refund of stripe.refunds.list({ created: { gte: since }, limit: 100 })) {
    if (refund.status !== "succeeded" || refund.currency !== currency) continue
    const bucket = totals.get(monthKeyFromSeconds(refund.created))
    if (bucket) bucket.refunded += refund.amount
  }

  return {
    currency,
    generatedAt: new Date().toISOString(),
    months: monthKeys.map((month): CollectedRevenueMonth => {
      const bucket = totals.get(month)!
      return {
        month,
        label: monthLabel(month),
        collected: bucket.collected,
        refunded: bucket.refunded,
        net: bucket.collected - bucket.refunded,
      }
    }),
  }
}

export const getCollectedRevenue = unstable_cache(
  computeCollectedRevenue,
  ["stripe-collected-revenue-v1"],
  { tags: [stripeRevenueCacheTag], revalidate: 60 * 60 }
)

export type CollectedRevenue = Awaited<ReturnType<typeof computeCollectedRevenue>>

export type FailedPaymentInvoice = {
  invoiceId: string
  customerId: string
  customerEmail: string | null
  customerName: string | null
  number: string | null
  amountRemaining: number
  currency: string
  attemptCount: number
  dueDate: number | null
  created: number
  hostedInvoiceUrl: string | null
  nextPaymentAttempt: number | null
}

/**
 * Open invoices where a charge failed or the due date passed: the failed
 * payment queue. Cached briefly; reminders and webhooks refresh it by tag.
 */
async function computeFailedPayments(): Promise<FailedPaymentInvoice[]> {
  const stripe = getStripe()
  const now = Date.now()
  const invoices: FailedPaymentInvoice[] = []

  for await (const invoice of stripe.invoices.list({ status: "open", limit: 100 })) {
    if (invoice.amount_remaining <= 0) continue
    const failed = invoice.attempt_count > 0
    const overdue = Boolean(invoice.due_date && invoice.due_date * 1000 < now)
    if (!failed && !overdue) continue
    invoices.push({
      invoiceId: invoice.id,
      customerId: typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id ?? "",
      customerEmail: invoice.customer_email ?? null,
      customerName: invoice.customer_name ?? null,
      number: invoice.number,
      amountRemaining: invoice.amount_remaining,
      currency: invoice.currency,
      attemptCount: invoice.attempt_count,
      dueDate: invoice.due_date,
      created: invoice.created,
      hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
      nextPaymentAttempt: invoice.next_payment_attempt,
    })
  }

  return invoices.sort((first, second) => first.created - second.created)
}

export const failedPaymentsCacheTag = "stripe-failed-payments"

export const getFailedPayments = unstable_cache(
  computeFailedPayments,
  ["stripe-failed-payments-v1"],
  { tags: [failedPaymentsCacheTag, stripeRevenueCacheTag], revalidate: 5 * 60 }
)
