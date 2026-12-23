import "server-only"

import type Stripe from "stripe"

import { fetchAllRows } from "@/lib/account/pagination"
import { getCardsOnFile, getOtherMethodsOnFile, type CardOnFile, type OtherMethodOnFile } from "@/lib/account/stripe-cards"
import { getRunningSubscriptions } from "@/lib/account/subscription-state"
import { getStripe } from "@/lib/stripe/server"
import { createAdminClient } from "@/lib/supabase/admin"

export type FamilyInvoice = {
  invoiceId: string
  customerId: string
  number: string | null
  status: string | null
  amountDue: number
  amountPaid: number
  amountRemaining: number
  currency: string
  created: number
  dueDate: number | null
  paidAt: number | null
  attemptCount: number
  hostedInvoiceUrl: string | null
  description: string | null
  failed: boolean
}

export type FamilyBillingAccount = {
  customerId: string
  label: string
  /** Who Stripe bills. This can be an authorized account, not the primary parent. */
  name: string | null
  email: string | null
  /** Stripe sign: negative is credit the family can use. */
  balance: number
  currency: string
  cards: CardOnFile[]
  otherMethods: OtherMethodOnFile[]
  deleted: boolean
}

export type FamilyStripeSummary = {
  accounts: FamilyBillingAccount[]
  invoices: FamilyInvoice[]
  subscriptions: { id: string; customerId: string; status: string; label: string; currentPeriodEnd: number | null; endsAt: number | null }[]
}

type FamilyParentRef = {
  parent_id: string | number
  user_id: string | null
  stripe_customer_id: string | null
}

/**
 * Every Stripe customer that bills this family. Checkout can create a
 * customer per enrollment, so this matches what the parent's own billing
 * page reads (getCustomerBillingContext): the parent's customer first, then
 * customers on the family's class and cheer enrollments.
 */
export async function getFamilyCustomerIds(parent: FamilyParentRef): Promise<string[]> {
  const admin = createAdminClient()
  const [userAthletes, parentAthletes] = await Promise.all([
    parent.user_id
      ? fetchAllRows<{ athlete_id: string | number }>((from, to) => admin.from("Athletes")
          .select("athlete_id", { count: from === 0 ? "exact" : undefined })
          .eq("user_id", parent.user_id!).order("athlete_id").range(from, to))
      : [],
    fetchAllRows<{ athlete_id: string | number }>((from, to) => admin.from("Athletes")
      .select("athlete_id", { count: from === 0 ? "exact" : undefined })
      .eq("parent_id", parent.parent_id).order("athlete_id").range(from, to)),
  ])
  const athleteIds = [...new Set([...userAthletes, ...parentAthletes].map((athlete) => String(athlete.athlete_id)))]

  const [classes, cheer] = athleteIds.length
    ? await Promise.all([
        fetchAllRows<{ stripe_customer_id: string | null }>((from, to) => admin.from("Enrollments")
          .select("enrollment_id,stripe_customer_id", { count: from === 0 ? "exact" : undefined })
          .in("athlete_id", athleteIds).not("stripe_customer_id", "is", null).order("enrollment_id").range(from, to)),
        fetchAllRows<{ parent_id: string | number | null; stripe_customer_id: string | null }>((from, to) => admin.from("CheerEnrollments")
          .select("enrollment_id,parent_id,stripe_customer_id", { count: from === 0 ? "exact" : undefined })
          .in("athlete_id", athleteIds).not("stripe_customer_id", "is", null).order("enrollment_id").range(from, to)),
      ])
    : [[], []]
  const ownedCheer = cheer.filter((row) => row.parent_id == null || String(row.parent_id) === String(parent.parent_id))

  return [...new Set([
    parent.stripe_customer_id,
    ...classes.map((row) => row.stripe_customer_id),
    ...ownedCheer.map((row) => row.stripe_customer_id),
  ].filter((id): id is string => Boolean(id)))]
}

/** Subscriptions Stripe can still charge for one athlete's classes and cheer. */
export async function getRunningAthleteSubscriptions(athleteId: string) {
  const admin = createAdminClient()
  const [classes, cheer] = await Promise.all([
    admin.from("Enrollments").select("stripe_customer_id,stripe_subscription_id").eq("athlete_id", athleteId),
    admin.from("CheerEnrollments").select("stripe_customer_id,tuition_subscription_id,fee_subscription_id").eq("athlete_id", athleteId),
  ])
  if (classes.error || cheer.error) throw new Error((classes.error ?? cheer.error)!.message)

  const rows = [...(classes.data ?? []), ...(cheer.data ?? [])] as Record<string, string | null>[]
  const customerIds = rows.flatMap((row) => row.stripe_customer_id ?? [])
  const savedIds = new Set(rows.flatMap((row) =>
    [row.stripe_subscription_id, row.tuition_subscription_id, row.fee_subscription_id].filter(Boolean)))

  // Metadata also finds a subscription that was never saved to an enrollment.
  return (await getRunningSubscriptions(customerIds)).filter((subscription) =>
    savedIds.has(subscription.id) || subscription.metadata.athlete_id === athleteId.trim())
}

function isFailedInvoice(invoice: Stripe.Invoice, now: number) {
  return (
    invoice.status === "open" &&
    invoice.amount_remaining > 0 &&
    (invoice.attempt_count > 0 || Boolean(invoice.due_date && invoice.due_date * 1000 < now))
  )
}

function toFamilyInvoice(invoice: Stripe.Invoice, customerId: string, now: number): FamilyInvoice {
  return {
    invoiceId: invoice.id,
    customerId,
    number: invoice.number,
    status: invoice.status,
    amountDue: invoice.amount_due,
    amountPaid: invoice.amount_paid,
    amountRemaining: invoice.amount_remaining,
    currency: invoice.currency,
    created: invoice.created,
    dueDate: invoice.due_date,
    paidAt: invoice.status_transitions.paid_at ?? null,
    attemptCount: invoice.attempt_count,
    hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
    description: invoice.lines.data[0]?.description ?? invoice.description ?? null,
    failed: isFailedInvoice(invoice, now),
  }
}

export async function getProductNames(subscriptions: Stripe.Subscription[]) {
  // Expanding data.items.data.price.product exceeds Stripe's four-level
  // expansion limit, so read each distinct product separately.
  const productIds = [...new Set(subscriptions.flatMap((subscription) =>
    subscription.items.data.flatMap((item) => (typeof item.price.product === "string" ? [item.price.product] : []))))]
  const products = await Promise.all(productIds.map((id) => getStripe().products.retrieve(id).catch(() => null)))
  return new Map(products.flatMap((product) => (product && !product.deleted ? [[product.id, product.name] as const] : [])))
}

/** Billing details across all of a family's Stripe customers, for staff. */
export async function getFamilyStripeSummary(customerIds: string[]): Promise<FamilyStripeSummary> {
  const stripe = getStripe()
  const now = new Date()
  const perCustomer = await Promise.all(customerIds.map(async (customerId, index) => {
    const [customer, invoices, subscriptions] = await Promise.all([
      stripe.customers.retrieve(customerId, { expand: ["invoice_settings.default_payment_method"] }),
      stripe.invoices.list({ customer: customerId, limit: 24 }),
      stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20, expand: ["data.default_payment_method"] }),
    ])
    const account: FamilyBillingAccount = {
      customerId,
      label: customerIds.length > 1 ? `Billing account ${index + 1}` : "Family billing",
      name: customer.deleted ? null : customer.name ?? null,
      email: customer.deleted ? null : customer.email ?? null,
      balance: customer.deleted ? 0 : customer.balance,
      currency: (customer.deleted ? null : customer.currency) ?? "usd",
      cards: getCardsOnFile(customer, subscriptions.data, now),
      otherMethods: getOtherMethodsOnFile(customer, subscriptions.data),
      deleted: Boolean(customer.deleted),
    }
    return { account, invoices: invoices.data, subscriptions: subscriptions.data }
  }))

  const currentSubscriptions = perCustomer.flatMap(({ account, subscriptions }) =>
    subscriptions
      .filter((subscription) => !["canceled", "incomplete_expired"].includes(subscription.status))
      .map((subscription) => ({ subscription, customerId: account.customerId })))
  const productNames = await getProductNames(currentSubscriptions.map(({ subscription }) => subscription))

  return {
    accounts: perCustomer.map(({ account }) => account),
    invoices: perCustomer
      .flatMap(({ account, invoices }) => invoices.map((invoice) => toFamilyInvoice(invoice, account.customerId, now.getTime())))
      .sort((first, second) => second.created - first.created)
      .slice(0, 24),
    subscriptions: currentSubscriptions.map(({ subscription, customerId }) => {
      const item = subscription.items.data[0]
      const productId = typeof item?.price.product === "string" ? item.price.product : null
      return {
        id: subscription.id,
        customerId,
        status: subscription.status,
        label: (productId ? productNames.get(productId) : null) ?? item?.price.nickname ?? "Subscription",
        currentPeriodEnd: item?.current_period_end ?? null,
        // A subscription set to cancel ends instead of renewing.
        endsAt: subscription.cancel_at ?? (subscription.cancel_at_period_end ? item?.current_period_end ?? null : null),
      }
    }),
  }
}

/** Open invoices with money owed across the family's customers, for reminders. */
export async function getOpenInvoices(customerIds: string[]) {
  const stripe = getStripe()
  const now = Date.now()
  const lists = await Promise.all(customerIds.map(async (customerId) => {
    const invoices = await stripe.invoices.list({ customer: customerId, status: "open", limit: 20 })
    return invoices.data
      .filter((invoice) => invoice.amount_remaining > 0)
      .map((invoice) => toFamilyInvoice(invoice, customerId, now))
  }))
  return lists.flat().sort((first, second) => first.created - second.created)
}

export type CustomerFamily = { parentId: string; name: string; email: string | null }

/**
 * Which family each Stripe customer belongs to: the parent's own customer, or
 * a customer saved on one of the family's class or cheer enrollments.
 */
export async function getFamiliesByCustomerId(customerIds: string[]): Promise<Map<string, CustomerFamily>> {
  const ids = [...new Set(customerIds.filter(Boolean))]
  const families = new Map<string, CustomerFamily>()
  if (!ids.length) return families

  const admin = createAdminClient()
  const [parentsByCustomer, classRows, cheerRows] = await Promise.all([
    admin.from("Parents").select("parent_id,user_id,first_name,last_name,email,stripe_customer_id").in("stripe_customer_id", ids),
    admin.from("Enrollments").select("athlete_id,stripe_customer_id").in("stripe_customer_id", ids),
    admin.from("CheerEnrollments").select("athlete_id,parent_id,stripe_customer_id").in("stripe_customer_id", ids),
  ])
  for (const result of [parentsByCustomer, classRows, cheerRows]) {
    if (result.error) throw new Error(result.error.message)
  }

  type ParentRow = { parent_id: string | number; user_id: string | null; first_name: string | null; last_name: string | null; email: string | null; stripe_customer_id?: string | null }
  const familyOf = (parent: ParentRow): CustomerFamily => ({
    parentId: String(parent.parent_id),
    name: [parent.first_name, parent.last_name].filter(Boolean).join(" ") || parent.email || `Family #${parent.parent_id}`,
    email: parent.email,
  })

  for (const parent of (parentsByCustomer.data ?? []) as ParentRow[]) {
    if (parent.stripe_customer_id) families.set(parent.stripe_customer_id, familyOf(parent))
  }

  const enrollmentRows = [
    ...((classRows.data ?? []) as { athlete_id: string | number | null; stripe_customer_id: string | null }[]).map((row) => ({ ...row, parent_id: null })),
    ...((cheerRows.data ?? []) as { athlete_id: string | number | null; parent_id: string | number | null; stripe_customer_id: string | null }[]),
  ].filter((row) => row.stripe_customer_id && !families.has(row.stripe_customer_id))
  if (!enrollmentRows.length) return families

  const athleteIds = [...new Set(enrollmentRows.flatMap((row) => (row.athlete_id == null ? [] : [String(row.athlete_id)])))]
  const { data: athletes, error: athleteError } = athleteIds.length
    ? await admin.from("Athletes").select("athlete_id,parent_id,user_id").in("athlete_id", athleteIds)
    : { data: [], error: null }
  if (athleteError) throw new Error(athleteError.message)
  const athleteById = new Map(((athletes ?? []) as { athlete_id: string | number; parent_id: string | number | null; user_id: string | null }[])
    .map((athlete) => [String(athlete.athlete_id), athlete]))

  const parentIds = new Set<string>()
  const userIds = new Set<string>()
  for (const row of enrollmentRows) {
    const athlete = row.athlete_id == null ? undefined : athleteById.get(String(row.athlete_id))
    const parentId = row.parent_id ?? athlete?.parent_id
    if (parentId != null) parentIds.add(String(parentId))
    else if (athlete?.user_id) userIds.add(athlete.user_id)
  }

  const [byId, byUser] = await Promise.all([
    parentIds.size ? admin.from("Parents").select("parent_id,user_id,first_name,last_name,email").in("parent_id", [...parentIds]) : { data: [], error: null },
    userIds.size ? admin.from("Parents").select("parent_id,user_id,first_name,last_name,email").in("user_id", [...userIds]) : { data: [], error: null },
  ])
  if (byId.error || byUser.error) throw new Error((byId.error ?? byUser.error)!.message)
  const parentsById = new Map(((byId.data ?? []) as ParentRow[]).map((parent) => [String(parent.parent_id), parent]))
  const parentsByUser = new Map(((byUser.data ?? []) as ParentRow[]).flatMap((parent) => (parent.user_id ? [[parent.user_id, parent] as const] : [])))

  for (const row of enrollmentRows) {
    if (!row.stripe_customer_id || families.has(row.stripe_customer_id)) continue
    const athlete = row.athlete_id == null ? undefined : athleteById.get(String(row.athlete_id))
    const parentId = row.parent_id ?? athlete?.parent_id
    const parent = parentId != null ? parentsById.get(String(parentId)) : athlete?.user_id ? parentsByUser.get(athlete.user_id) : undefined
    if (parent) families.set(row.stripe_customer_id, familyOf(parent))
  }

  return families
}
