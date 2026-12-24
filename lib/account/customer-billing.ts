import "server-only"

import { cache } from "react"
import type Stripe from "stripe"
import { getAccountSession, getParentForUser, hasFamilyPermission, familyPermissionMessages, type AccountSession, type FamilyPermission } from "@/lib/account/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { getStripe } from "@/lib/stripe/server"
import { getCardsOnFile } from "@/lib/account/stripe-cards"
import { fetchAllRows } from "@/lib/account/pagination"
import { saveScheduledEnd } from "@/lib/account/scheduled-end"
import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import type { BillingBalance, BillingCreditPage, BillingInvoice, BillingInvoiceDetail, BillingInvoicePage, BillingSubscription, CustomerBillingData, NextPayment } from "@/lib/account/customer-billing-types"
import { getDateKeyInTimeZone } from "@/lib/date_keys"

export class BillingError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

type Athlete = { athlete_id: string | number; first_name: string | null; last_name: string | null }
type Enrollment = {
  enrollment_id: string | number
  athlete_id: string | number
  parent_id?: string | number | null
  stripe_customer_id: string | null
  stripe_subscription_id?: string | null
  tuition_subscription_id?: string | null
  fee_subscription_id?: string | null
}
type BillingLink = { kind: "class" | "cheer"; enrollmentId: string; athleteName: string; subscriptionIds: string[] }
export type BillingContext = {
  userId: string
  familyAccess: AccountSession["familyAccess"]
  customerIds: string[]
  links: BillingLink[]
}

const stripeId = (value: string | { id: string } | null | undefined) => typeof value === "string" ? value : value?.id ?? null

/**
 * Build the allowlist from authenticated database records, never browser IDs.
 * Memoized per request so dashboard cards and the billing section share it.
 */
export const getCustomerBillingContext = cache(async (): Promise<BillingContext> => {
  const session = await getAccountSession()
  if (!session) throw new BillingError("Sign in to view billing.", 401)
  if (!session.isParent) throw new BillingError("Parent access is required.", 403)
  const parent = await getParentForUser(session.primaryUserId ?? session.userId)
  if (!parent) throw new BillingError("Your family profile could not be found.", 404)
  const admin = createAdminClient()
  const [userAthletes, parentAthletes] = await Promise.all([
    fetchAllRows<Athlete>((from, to) => admin.from("Athletes")
      .select("athlete_id,first_name,last_name", { count: from === 0 ? "exact" : undefined })
      .eq("user_id", session.primaryUserId ?? session.userId).order("athlete_id").range(from, to)),
    fetchAllRows<Athlete>((from, to) => admin.from("Athletes")
      .select("athlete_id,first_name,last_name", { count: from === 0 ? "exact" : undefined })
      .eq("parent_id", parent.parent_id).order("athlete_id").range(from, to)),
  ])
  const athletes = [...new Map([...userAthletes, ...parentAthletes].map(athlete => [String(athlete.athlete_id), athlete])).values()]
  const athleteNames = new Map(athletes.map(athlete => [String(athlete.athlete_id),
    [athlete.first_name, athlete.last_name].filter(Boolean).join(" ") || "Athlete"]))
  const athleteIds = athletes.map(athlete => athlete.athlete_id)
  const [classes, cheer] = athleteIds.length ? await Promise.all([
    fetchAllRows<Enrollment>((from, to) => admin.from("Enrollments")
      .select("enrollment_id,athlete_id,stripe_customer_id,stripe_subscription_id", { count: from === 0 ? "exact" : undefined })
      .in("athlete_id", athleteIds).order("enrollment_id").range(from, to)),
    fetchAllRows<Enrollment>((from, to) => admin.from("CheerEnrollments")
      .select("enrollment_id,athlete_id,parent_id,stripe_customer_id,tuition_subscription_id,fee_subscription_id", { count: from === 0 ? "exact" : undefined })
      .in("athlete_id", athleteIds).order("enrollment_id").range(from, to)),
  ]) : [[], []]
  const ownedCheer = cheer.filter(row => row.parent_id == null || String(row.parent_id) === String(parent.parent_id))
  const links: BillingLink[] = [
    ...classes.map(row => ({ kind: "class" as const, enrollmentId: String(row.enrollment_id),
      athleteName: athleteNames.get(String(row.athlete_id))!, subscriptionIds: [row.stripe_subscription_id].filter((id): id is string => Boolean(id)) })),
    ...ownedCheer.map(row => ({ kind: "cheer" as const, enrollmentId: String(row.enrollment_id),
      athleteName: athleteNames.get(String(row.athlete_id))!, subscriptionIds: [row.tuition_subscription_id, row.fee_subscription_id].filter((id): id is string => Boolean(id)) })),
  ]
  const customerIds = [...new Set([parent.stripe_customer_id, ...classes.map(row => row.stripe_customer_id),
    ...ownedCheer.map(row => row.stripe_customer_id)].filter((id): id is string => Boolean(id)))]
  return { userId: session.userId, familyAccess: session.familyAccess, customerIds, links }
})

/** Server-side enforcement of authorized-account permission levels. */
export function requireBillingPermission(context: BillingContext, permission: FamilyPermission) {
  if (!hasFamilyPermission(context, permission)) {
    throw new BillingError(familyPermissionMessages[permission], 403)
  }
}

function requireBillingCustomer(context: BillingContext, customerId: string | null) {
  if (!customerId || !context.customerIds.includes(customerId)) {
    throw new BillingError("This billing record does not belong to your account.", 403)
  }
  return customerId
}

function findLink(context: BillingContext, subscription: Stripe.Subscription) {
  return context.links.find(link => link.subscriptionIds.includes(subscription.id)) ?? context.links.find(link =>
    link.kind === (subscription.metadata.enrollment_kind === "cheer" ? "cheer" : "class") &&
    link.enrollmentId === (link.kind === "cheer" ? subscription.metadata.cheer_enrollment_id : subscription.metadata.enrollment_id))
}

function canManage(subscription: Stripe.Subscription, link: BillingLink | undefined) {
  return Boolean(link?.subscriptionIds.includes(subscription.id) &&
    ["active", "trialing", "past_due", "unpaid"].includes(subscription.status) &&
    !subscription.schedule && (!subscription.cancel_at || subscription.cancel_at_period_end))
}

async function listSubscriptions(customerId: string) {
  const subscriptions: Stripe.Subscription[] = []
  for await (const subscription of getStripe().subscriptions.list({ customer: customerId, status: "all", limit: 100 })) {
    subscriptions.push(subscription)
  }
  return subscriptions
}

// Product names rarely change; keep them for an hour per server instance so
// each billing load does not re-read every product from Stripe.
const productNameTtlMs = 60 * 60 * 1000
const productNameCache = new Map<string, { name: string | null; expiresAt: number }>()

async function getSubscriptionProductNames(subscriptions: Stripe.Subscription[]) {
  // Expanding data.items.data.price.product exceeds Stripe's four-level limit.
  // Read each distinct product separately, only when rendering billing information.
  const productIds = [...new Set(subscriptions.flatMap(subscription => subscription.items.data
    .map(item => item.price.product).filter((product): product is string => typeof product === "string")))]
  const now = Date.now()
  const missing = productIds.filter(id => (productNameCache.get(id)?.expiresAt ?? 0) <= now)
  const products = await Promise.all(missing.map(id => getStripe().products.retrieve(id)))
  for (const product of products) {
    productNameCache.set(product.id, { name: product.deleted ? null : product.name, expiresAt: now + productNameTtlMs })
  }
  return new Map(productIds.flatMap(id => {
    const name = productNameCache.get(id)?.name
    return name ? [[id, name] as const] : []
  }))
}

function subscriptionRecord(context: BillingContext, subscription: Stripe.Subscription, customerDefault: string | null, productNames: Map<string, string>): BillingSubscription {
  const link = findLink(context, subscription)
  const first = subscription.items.data[0]
  const role = subscription.metadata.subscription_role ?? null
  const items = subscription.items.data.map(item => {
    const product = item.price.product
    const name = typeof product === "string" ? productNames.get(product) : !product.deleted ? product.name : null
    return { name: name ?? item.price.nickname ?? "Subscription",
      amount: item.price.unit_amount, quantity: item.quantity ?? 1,
      interval: item.price.recurring?.interval ?? null, intervalCount: item.price.recurring?.interval_count ?? 1 }
  })
  return { id: subscription.id, customerId: stripeId(subscription.customer)!,
    name: items.map(item => item.name).join(" + ") || "Subscription", athleteName: link?.athleteName ?? null,
    kind: link?.kind ?? "other", role, status: subscription.status, currency: subscription.currency,
    items, periodStart: first?.current_period_start ?? null, periodEnd: first?.current_period_end ?? null,
    cancelAt: subscription.cancel_at, cancelAtPeriodEnd: subscription.cancel_at_period_end,
    endedAt: subscription.ended_at, paymentMethodId: stripeId(subscription.default_payment_method) ??
      (subscription.default_source ? null : customerDefault), canManage: canManage(subscription, link) }
}

function invoiceRecord(invoice: Stripe.Invoice): BillingInvoice {
  return { id: invoice.id, customerId: stripeId(invoice.customer)!, number: invoice.number,
    created: invoice.created, status: invoice.status ?? "draft", currency: invoice.currency,
    total: invoice.total, amountPaid: invoice.amount_paid, amountRemaining: invoice.amount_remaining,
    dueDate: invoice.due_date, pdfUrl: invoice.invoice_pdf ?? null, paymentUrl: invoice.status === "open" ? invoice.hosted_invoice_url ?? null : null }
}

export async function getBillingInvoicePage(context: BillingContext, customerId: string, cursor?: string): Promise<BillingInvoicePage> {
  requireBillingCustomer(context, customerId)
  if (cursor && !/^in_[a-zA-Z0-9]+$/.test(cursor)) throw new BillingError("Invalid invoice cursor.")
  const page = await getStripe().invoices.list({ customer: customerId, limit: 12, ...(cursor ? { starting_after: cursor } : {}) })
  return { customerId, invoices: page.data.map(invoiceRecord), nextCursor: page.has_more ? page.data.at(-1)?.id ?? null : null }
}

export async function getBillingCreditPage(context: BillingContext, customerId: string, cursor?: string): Promise<BillingCreditPage> {
  requireBillingCustomer(context, customerId)
  if (cursor && !/^cbtxn_[a-zA-Z0-9]+$/.test(cursor)) throw new BillingError("Invalid credit history cursor.")
  const page = await getStripe().customers.listBalanceTransactions(customerId, {
    limit: 12, expand: ["data.invoice", "data.credit_note"], ...(cursor ? { starting_after: cursor } : {}),
  })
  return { customerId, transactions: page.data.map(transaction => ({
    id: transaction.id, customerId, created: transaction.created, currency: transaction.currency,
    type: transaction.type, amount: transaction.amount, endingBalance: transaction.ending_balance,
    invoiceId: stripeId(transaction.invoice),
    invoiceNumber: typeof transaction.invoice === "object" ? transaction.invoice?.number ?? null : null,
    creditNoteNumber: typeof transaction.credit_note === "object" ? transaction.credit_note?.number ?? null : null,
    // Stripe adjustment descriptions can contain staff-only notes. Expose only billing references.
  })), nextCursor: page.has_more ? page.data.at(-1)?.id ?? null : null }
}

export async function getBillingInvoice(context: BillingContext, invoiceId: string): Promise<BillingInvoiceDetail> {
  const stripe = getStripe()
  const invoice = await stripe.invoices.retrieve(invoiceId)
  requireBillingCustomer(context, stripeId(invoice.customer))
  const lines: BillingInvoiceDetail["lines"] = []
  // The embedded lines on an invoice are truncated; paginate the full breakdown.
  for await (const line of stripe.invoices.listLineItems(invoiceId, { limit: 100 })) {
    lines.push({ id: line.id, description: line.description ?? "Invoice item", amount: line.amount,
      quantity: line.quantity, periodStart: line.period.start, periodEnd: line.period.end })
  }
  return { ...invoiceRecord(invoice), lines, subtotal: invoice.subtotal,
    discount: invoice.total_discount_amounts?.reduce((total, discount) => total + discount.amount, 0) ?? 0,
    tax: invoice.total_taxes?.reduce((total, tax) => total + tax.amount, 0) ?? 0,
    startingBalance: invoice.starting_balance,
    creditNotes: invoice.pre_payment_credit_notes_amount + invoice.post_payment_credit_notes_amount }
}

/** Stripe signs: a negative amount is available credit; positive is carried to the next invoice. */
function customerBalances(customer: Stripe.Customer, fallbackCurrency?: string | null): BillingBalance[] {
  // The multi-currency field uses the opposite sign to customer.balance and the ledger.
  const balances = new Map(Object.entries(customer.invoice_credit_balance ?? {}).map(([currency, amount]) => [currency, -amount]))
  const currency = customer.currency ?? fallbackCurrency
  if (currency && !balances.has(currency)) balances.set(currency, customer.balance)
  return [...balances].map(([currency, amount]) => ({ currency, amount }))
}

/**
 * One customer read and one open-invoice list per billing account, shared by
 * the credit card, next payment, and "needs your attention" strip in a request.
 */
const getFamilyBillingSnapshot = cache(async (context: BillingContext) => {
  if (!context.customerIds.length) return []
  const stripe = getStripe()
  return Promise.all(context.customerIds.map(async customerId => {
    const [customer, openInvoices, subscriptions] = await Promise.all([
      stripe.customers.retrieve(customerId, { expand: ["invoice_credit_balance", "invoice_settings.default_payment_method"] }),
      stripe.invoices.list({ customer: customerId, status: "open", limit: 20 }),
      // Checkout saves the card on the subscription, so read those cards too.
      stripe.subscriptions.list({ customer: customerId, limit: 100, expand: ["data.default_payment_method"] }),
    ])
    return { customerId, customer, openInvoices: openInvoices.data, subscriptions: subscriptions.data }
  }))
})

/** The family's Stripe balance per currency, summed across its billing accounts. */
export async function getCustomerBalanceTotals(context: BillingContext): Promise<BillingBalance[]> {
  const snapshot = await getFamilyBillingSnapshot(context)
  const totals = new Map<string, number>()
  for (const { customer } of snapshot) {
    if (customer.deleted) continue
    for (const { currency, amount } of customerBalances(customer)) totals.set(currency, (totals.get(currency) ?? 0) + amount)
  }
  return [...totals].map(([currency, amount]) => ({ currency, amount }))
}

export type BillingAlert =
  | { kind: "open_invoice"; invoiceId: string; number: string | null; amountRemaining: number; currency: string; dueDate: number | null; failed: boolean; paymentUrl: string | null }
  | { kind: "card_expiring"; label: string; last4: string | null; expiry: string; expired: boolean }

/** Unpaid or failed invoices and default cards that expire within 30 days. */
export async function getBillingAlerts(context: BillingContext, now = new Date()): Promise<BillingAlert[]> {
  const snapshot = await getFamilyBillingSnapshot(context)
  const alerts: BillingAlert[] = []

  for (const { customer, openInvoices, subscriptions } of snapshot) {
    for (const invoice of openInvoices) {
      if (invoice.amount_remaining <= 0) continue
      const failed = invoice.attempt_count > 0
      const overdue = Boolean(invoice.due_date && invoice.due_date * 1000 < now.getTime())
      if (!failed && !overdue && invoice.collection_method === "charge_automatically") continue
      alerts.push({ kind: "open_invoice", invoiceId: invoice.id, number: invoice.number, amountRemaining: invoice.amount_remaining,
        currency: invoice.currency, dueDate: invoice.due_date, failed, paymentUrl: invoice.hosted_invoice_url ?? null })
    }
    for (const card of getCardsOnFile(customer, subscriptions, now)) {
      if (!card.expired && !card.expiresSoon) continue
      alerts.push({ kind: "card_expiring", label: card.brand ?? "Card", last4: card.last4,
        expiry: `${String(card.expMonth).padStart(2, "0")}/${card.expYear}`, expired: card.expired })
    }
  }
  return alerts
}

// Stripe keeps renewing past-due subscriptions, but does not charge unpaid ones.
const renewingStatuses = new Set(["active", "trialing", "past_due"])

/**
 * The family's next automatic charge. Subscriptions that renew on the same day
 * are added together, since that is what the family sees leave their account.
 */
export async function getNextPayment(context: BillingContext): Promise<NextPayment | null> {
  const snapshot = await getFamilyBillingSnapshot(context)
  const renewals = snapshot.flatMap(({ customer, subscriptions }) => customer.deleted ? [] : subscriptions.flatMap(subscription => {
    const renewsAt = subscription.items.data[0]?.current_period_end
    if (!renewsAt || subscription.pause_collection || !renewingStatuses.has(subscription.status)) return []
    const endsFirst = subscription.cancel_at_period_end || Boolean(subscription.cancel_at && subscription.cancel_at <= renewsAt)
    return endsFirst ? [] : [{ customer, subscription, renewsAt }]
  }))
  if (!renewals.length) return null

  const first = renewals.reduce((earliest, renewal) => renewal.renewsAt < earliest.renewsAt ? renewal : earliest)
  const currency = first.subscription.currency
  const dayOf = (seconds: number) => getDateKeyInTimeZone(new Date(seconds * 1000))
  const due = renewals.filter(renewal => dayOf(renewal.renewsAt) === dayOf(first.renewsAt) && renewal.subscription.currency === currency)

  const [charge, productNames] = await Promise.all([
    previewCharge(due, currency).catch(error => {
      console.error("The next payment could not be previewed", error)
      return null
    }),
    getSubscriptionProductNames(due.map(renewal => renewal.subscription)),
  ])
  const prices = due.flatMap(({ subscription }) => subscription.items.data.map(item =>
    item.price.unit_amount === null ? null : item.price.unit_amount * (item.quantity ?? 1)))
  const listedPrice = prices.reduce<number | null>((total, price) => total === null || price === null ? null : total + price, 0)
  const methods = new Map(due.flatMap(({ customer, subscription }) => {
    const method = subscription.default_payment_method ??
      (subscription.default_source ? null : customer.invoice_settings?.default_payment_method)
    if (!method || typeof method === "string") return []
    return [[method.id, { label: method.card?.brand ?? method.us_bank_account?.bank_name ?? method.type.replaceAll("_", " "),
      last4: method.card?.last4 ?? method.us_bank_account?.last4 ?? null }] as const]
  }))

  return { date: first.renewsAt, currency, amount: charge ? charge.amount : listedPrice, exact: Boolean(charge),
    creditApplied: charge?.creditApplied ?? 0, methods: [...methods.values()],
    items: due.map(({ subscription }) => {
      const { id, name, athleteName, role } = subscriptionRecord(context, subscription, null, productNames)
      return { subscriptionId: id, name, athleteName, role }
    }) }
}

/** What Stripe will charge for these renewals, after discounts, taxes, and account credit. */
async function previewCharge(renewals: { customer: Stripe.Customer; subscription: Stripe.Subscription }[], currency: string) {
  const previews = await Promise.all(renewals.map(({ customer, subscription }) =>
    getStripe().invoices.createPreview({ customer: customer.id, subscription: subscription.id })))
  const accounts = new Map<string, { customer: Stripe.Customer; total: number }>()
  const countedItems = new Set<string>()

  previews.forEach((preview, index) => {
    const { customer } = renewals[index]
    const account = accounts.get(customer.id) ?? { customer, total: 0 }
    account.total += preview.total
    // A one-off charge waiting on the account shows in every preview, but is
    // only billed once.
    for (const line of preview.lines.data) {
      const invoiceItem = line.parent?.invoice_item_details?.invoice_item
      if (!invoiceItem) continue
      if (countedItems.has(invoiceItem)) account.total -= line.amount
      else countedItems.add(invoiceItem)
    }
    accounts.set(customer.id, account)
  })

  // Each preview also spends the whole account balance, so use the totals from
  // before it and apply the balance here once.
  let amount = 0
  let creditApplied = 0
  for (const { customer, total } of accounts.values()) {
    const balance = customerBalances(customer, currency).find(item => item.currency === currency)?.amount ?? 0
    const charged = Math.max(0, total + balance)
    amount += charged
    creditApplied += Math.max(0, total - charged)
  }
  return { amount, creditApplied }
}

/**
 * The billing summary. Invoice and credit history are loaded separately when
 * a family opens those sections unless includeHistory is set.
 */
export async function getCustomerBilling(context: BillingContext, { includeHistory = false }: { includeHistory?: boolean } = {}): Promise<CustomerBillingData> {
  const stripe = context.customerIds.length ? getStripe() : null
  const accounts = await Promise.all(context.customerIds.map(async (customerId, index) => {
    const [customer, subscriptions, invoicePage, creditPage, methods] = await Promise.all([
      stripe!.customers.retrieve(customerId, { expand: ["invoice_credit_balance"] }),
      listSubscriptions(customerId),
      includeHistory ? getBillingInvoicePage(context, customerId) : null,
      includeHistory ? getBillingCreditPage(context, customerId) : null,
      (async () => {
        const result: Stripe.PaymentMethod[] = []
        for await (const method of stripe!.customers.listPaymentMethods(customerId, { limit: 100 })) result.push(method)
        return result
      })(),
    ])
    if (customer.deleted) throw new BillingError("A billing account is no longer available. Please contact us.")
    const defaultMethod = stripeId(customer.invoice_settings.default_payment_method)
    const productNames = await getSubscriptionProductNames(subscriptions)
    const records = subscriptions.map(subscription => subscriptionRecord(context, subscription, defaultMethod, productNames))
    const balances = customerBalances(customer,
      creditPage?.transactions[0]?.currency ?? subscriptions[0]?.currency ?? invoicePage?.invoices[0]?.currency)
    return { invoicePage, creditPage, subscriptions: records, customer: { id: customerId,
      label: context.customerIds.length > 1 ? `Billing account ${index + 1}` : "Family billing",
      balances,
      email: customer.email, methods: methods.map(method => ({ id: method.id,
        label: method.card?.brand ?? method.us_bank_account?.bank_name ?? method.type.replaceAll("_", " "),
        last4: method.card?.last4 ?? method.us_bank_account?.last4 ?? method.sepa_debit?.last4 ?? null,
        expiry: method.card ? `${String(method.card.exp_month).padStart(2, "0")}/${method.card.exp_year}` : null,
        isDefault: method.id === defaultMethod,
        inUse: records.some(record => !isEndedSubscription(record.status) && record.paymentMethodId === method.id) })) } }
  }))
  return { customers: accounts.map(account => account.customer),
    subscriptions: accounts.flatMap(account => account.subscriptions).sort((a, b) => (b.periodStart ?? 0) - (a.periodStart ?? 0)),
    invoicePages: accounts.flatMap(account => account.invoicePage ? [account.invoicePage] : []),
    creditPages: accounts.flatMap(account => account.creditPage ? [account.creditPage] : []),
    historyLoaded: includeHistory,
    canAddPaymentMethod: Boolean(getPublishableKey()) && hasFamilyPermission(context, "pay"),
    access: { canPay: hasFamilyPermission(context, "pay"), canManage: hasFamilyPermission(context, "manage") } }
}

export async function changeBillingSubscription(context: BillingContext, subscriptionId: string, action: "cancel" | "keep") {
  const stripe = getStripe()
  const subscription = await stripe.subscriptions.retrieve(subscriptionId)
  requireBillingCustomer(context, stripeId(subscription.customer))
  const link = findLink(context, subscription)
  if (!canManage(subscription, link)) throw new BillingError("This subscription cannot be changed here. Please contact us.")
  // Cheer tuition and fees form one enrollment. Never cancel only one half.
  if (link!.kind === "cheer" && link!.subscriptionIds.length !== 2) {
    throw new BillingError("The cheer billing pair is incomplete. Please contact us before changing it.")
  }
  const group = link!.kind === "cheer" ? await Promise.all(link!.subscriptionIds.map(id => stripe.subscriptions.retrieve(id))) : [subscription]
  if (action === "keep" && group.some(item => isEndedSubscription(item.status))) {
    throw new BillingError("One of the cheer subscriptions has already ended. Please contact us to restart the enrollment.")
  }
  for (const item of group) {
    requireBillingCustomer(context, stripeId(item.customer))
    if (!isEndedSubscription(item.status) && !canManage(item, link)) throw new BillingError("A linked subscription cannot be changed here. Please contact us.")
  }
  // Preflight every member before making changes; retrying a partial failure is safe.
  const updated: Stripe.Subscription[] = []
  for (const item of group) {
    updated.push(isEndedSubscription(item.status) || item.cancel_at_period_end === (action === "cancel") ? item :
      await stripe.subscriptions.update(item.id, { cancel_at_period_end: action === "cancel", proration_behavior: "none" }))
  }
  // Staff see the change right away. Stripe has it already and also sends it to
  // the webhook, so a database problem must not look like a failed cancellation.
  await saveScheduledEnd({ kind: link!.kind, enrollmentId: link!.enrollmentId, subscriptions: updated }).catch(error =>
    console.error("A scheduled subscription change could not be saved", { subscriptionId, error }))
}

export async function createBillingSetupIntent(context: BillingContext, customerId: string) {
  requireBillingCustomer(context, customerId)
  const publishableKey = getPublishableKey()
  const stripeAccount = process.env.STRIPE_CONNECTED_ACCOUNT_ID?.trim()
  if (!publishableKey || !stripeAccount) throw new BillingError("Adding cards is not configured yet. Please contact us.")
  const intent = await getStripe().setupIntents.create({ customer: customerId, usage: "off_session", payment_method_types: ["card"],
    metadata: { user_id: context.userId, purpose: "dashboard_payment_method" } })
  return { clientSecret: intent.client_secret, publishableKey, stripeAccount }
}

function getPublishableKey() {
  const key = process.env.STRIPE_PUBLISHABLE_KEY
  return key?.startsWith("pk_") ? key : null
}

export async function changeBillingPaymentMethod(context: BillingContext, customerId: string, methodId: string, action: "default" | "remove") {
  requireBillingCustomer(context, customerId)
  const stripe = getStripe()
  const method = await stripe.paymentMethods.retrieve(methodId)
  if (stripeId(method.customer) !== customerId) throw new BillingError("This payment method does not belong to your billing account.", 403)
  const [customer, subscriptions] = await Promise.all([stripe.customers.retrieve(customerId), listSubscriptions(customerId)])
  if (customer.deleted) throw new BillingError("The billing account is no longer available.")
  const current = subscriptions.filter(subscription => !isEndedSubscription(subscription.status))
  if (action === "remove") {
    if (stripeId(customer.invoice_settings.default_payment_method) === methodId || current.some(subscription => stripeId(subscription.default_payment_method) === methodId)) {
      throw new BillingError("Choose a different default payment method before removing this one.")
    }
    if (current.some(subscription => !subscription.default_payment_method && !subscription.default_source) && !customer.invoice_settings.default_payment_method && !customer.default_source) {
      throw new BillingError("Set a default payment method before removing cards while subscriptions are running.")
    }
    await stripe.paymentMethods.detach(methodId)
    return
  }
  // Subscription-level overrides otherwise keep charging the old card.
  for (const subscription of current) {
    await stripe.subscriptions.update(subscription.id, { default_payment_method: methodId })
  }
  await stripe.customers.update(customerId, { invoice_settings: { default_payment_method: methodId } })
}
