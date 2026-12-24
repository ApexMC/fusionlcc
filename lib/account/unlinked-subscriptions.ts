import "server-only"

import { cache } from "react"
import type Stripe from "stripe"

import { getCombinedSubscriptionStatus } from "@/lib/account/cheer-payments"
import { isMissingResource } from "@/lib/account/class-checkout"
import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import { fetchAthletes, fetchCheerEnrollments, fetchCheerTeams, fetchEnrollments, fetchParents } from "@/lib/account/data/fetchers"
import { cheerEnrollmentSelect, enrollmentSelectWithPayments, firstRelation, toDisplayEnrollment, toId } from "@/lib/account/data/shared"
import { getFamiliesByCustomerId, getProductNames } from "@/lib/account/family-stripe"
import { fetchAllRows } from "@/lib/account/pagination"
import { OPEN_ENROLLMENT_STATUSES } from "@/lib/account/parent-enrollments"
import {
  checkSubscriptionLink,
  isLikelyLink,
  type LinkableEnrollment,
  type LinkableSubscription,
  type SubscriptionLinkKind,
  type SubscriptionLinkRole,
} from "@/lib/account/subscription-link"
import { cancelSubscriptionNow, expireOpenCheckouts } from "@/lib/account/subscription-state"
import type { AthleteRecord, CheerEnrollmentRecord, CheerTeamRecord, EnrollmentRecord, ParentRecord } from "@/lib/account/types"
import { getStripe, getSubscriptionPeriod } from "@/lib/stripe/server"
import { createAdminClient } from "@/lib/supabase/admin"

export type UnlinkedSubscription = LinkableSubscription & {
  status: string
  customerName: string | null
  customerEmail: string | null
  productName: string
  /** Null when a price has no fixed amount. */
  amount: number | null
  currency: string
  interval: string | null
  intervalCount: number
  discounted: boolean
  /** Unix seconds. */
  created: number
  renewsAt: number | null
  /** Set when the subscription ends instead of renewing. */
  endsAt: number | null
  paused: boolean
}

export type UnlinkedSubscriptionsData = {
  subscriptions: UnlinkedSubscription[]
  /**
   * Enrollments a subscription can be linked to, plus the customer's own that
   * cannot take it, so staff can be told why.
   */
  enrollments: LinkableEnrollment[]
}

function getStripeId(value: string | { id: string }) {
  return typeof value === "string" ? value : value.id
}

function displayName(person: { first_name?: string | null; last_name?: string | null } | null | undefined, fallback: string) {
  return [person?.first_name, person?.last_name].filter(Boolean).join(" ") || fallback
}

function getCheerPriceIds(teams: CheerTeamRecord[]) {
  return new Set(teams.flatMap((team) =>
    [team.tuition_price_id?.trim(), team.fee_price_id?.trim()].filter((id): id is string => Boolean(id))))
}

function getNamedEnrollment({ metadata }: Stripe.Subscription): LinkableSubscription["namedEnrollment"] {
  if (metadata.cheer_enrollment_id) return { kind: "cheer", enrollmentId: metadata.cheer_enrollment_id }
  return metadata.enrollment_id ? { kind: "class", enrollmentId: metadata.enrollment_id } : null
}

function toLinkableSubscription(
  subscription: Stripe.Subscription,
  cheerPriceIds: Set<string>,
  family: LinkableSubscription["family"]
): LinkableSubscription {
  const priceIds = [...new Set(subscription.items.data.map((item) => item.price.id))]
  const role = subscription.metadata.subscription_role

  return {
    subscriptionId: subscription.id,
    customerId: getStripeId(subscription.customer),
    priceIds,
    hasCheerPrice: priceIds.some((id) => cheerPriceIds.has(id)),
    namedEnrollment: getNamedEnrollment(subscription),
    namedRole: role === "tuition" || role === "fee" ? role : null,
    family: family ? { parentId: family.parentId, name: family.name } : null,
  }
}

function parentFields(parent: ParentRecord | null | undefined) {
  return {
    parentId: toId(parent?.parent_id),
    parentName: displayName(parent, "Unknown parent"),
    parentEmail: parent?.email ?? null,
    parentCustomerId: parent?.stripe_customer_id ?? null,
  }
}

function toLinkableClassEnrollment(enrollment: EnrollmentRecord, parent: ParentRecord | null | undefined): LinkableEnrollment {
  const display = toDisplayEnrollment(enrollment)

  return {
    kind: "class",
    enrollmentId: display.enrollmentId,
    athleteName: display.athleteName,
    programName: display.className,
    status: display.status,
    customerId: display.stripeCustomerId,
    ...parentFields(parent),
    priceId: display.stripePriceId,
    subscriptionId: display.stripeSubscriptionId,
    paymentStatus: display.paymentStatus,
  }
}

function toLinkableCheerEnrollment(
  enrollment: CheerEnrollmentRecord,
  athlete: AthleteRecord | null | undefined,
  team: CheerTeamRecord | null | undefined,
  parent: ParentRecord | null | undefined
): LinkableEnrollment {
  return {
    kind: "cheer",
    enrollmentId: String(enrollment.enrollment_id),
    athleteName: displayName(athlete, "Unknown athlete"),
    programName: team?.team_name ?? "Unassigned team",
    status: enrollment.status ?? "unknown",
    customerId: enrollment.stripe_customer_id ?? null,
    ...parentFields(parent),
    tuitionPriceId: team?.tuition_price_id ?? null,
    feePriceId: team?.fee_price_id ?? null,
    tuitionSubscriptionId: enrollment.tuition_subscription_id ?? null,
    feeSubscriptionId: enrollment.fee_subscription_id ?? null,
  }
}

/** Every subscription ID saved on an enrollment, including closed ones. */
async function getLinkedSubscriptionIds() {
  const admin = createAdminClient()
  const [classes, cheer] = await Promise.all([
    fetchAllRows<{ stripe_subscription_id: string }>((from, to) => admin.from("Enrollments")
      .select("enrollment_id,stripe_subscription_id", { count: from === 0 ? "exact" : undefined })
      .not("stripe_subscription_id", "is", null).order("enrollment_id").range(from, to)),
    fetchAllRows<{ tuition_subscription_id: string | null; fee_subscription_id: string | null }>((from, to) => admin.from("CheerEnrollments")
      .select("enrollment_id,tuition_subscription_id,fee_subscription_id", { count: from === 0 ? "exact" : undefined })
      .or("tuition_subscription_id.not.is.null,fee_subscription_id.not.is.null").order("enrollment_id").range(from, to)),
  ])

  return new Set([
    ...classes.map((row) => row.stripe_subscription_id),
    ...cheer.flatMap((row) => [row.tuition_subscription_id, row.fee_subscription_id]),
  ])
}

async function getOpenEnrollments(teams: CheerTeamRecord[]) {
  const statuses = [...OPEN_ENROLLMENT_STATUSES]
  const [classes, cheer, athletes, parents] = await Promise.all([
    fetchEnrollments({ statuses }),
    fetchCheerEnrollments({ statuses }),
    fetchAthletes(),
    fetchParents(),
  ])
  const athleteById = new Map(athletes.map((athlete) => [String(athlete.athlete_id), athlete]))
  const teamById = new Map(teams.map((team) => [String(team.team_id), team]))
  const parentById = new Map(parents.map((parent) => [String(parent.parent_id), parent]))
  const parentByUserId = new Map(parents.flatMap((parent) => (parent.user_id ? [[parent.user_id, parent] as const] : [])))
  const findParent = (parentId: string | number | null | undefined, athlete: AthleteRecord | null | undefined) => {
    const id = toId(parentId ?? athlete?.parent_id)
    return id ? parentById.get(id) : athlete?.user_id ? parentByUserId.get(athlete.user_id) : undefined
  }

  return [
    ...cheer.map((enrollment) => {
      const athlete = athleteById.get(String(enrollment.athlete_id))
      return toLinkableCheerEnrollment(enrollment, athlete, teamById.get(String(enrollment.team_id)), findParent(enrollment.parent_id, athlete))
    }),
    ...classes.map((enrollment) =>
      toLinkableClassEnrollment(enrollment, findParent(null, firstRelation(enrollment.Athletes)))),
  ]
}

/**
 * Every subscription Stripe can still charge, with its customer. Memoized per
 * request so the sections of the billing page share one read.
 */
export const listRunningSubscriptions = cache(async () => {
  const running: Stripe.Subscription[] = []
  for await (const subscription of getStripe().subscriptions.list({ limit: 100, expand: ["data.customer"] })) {
    if (!isEndedSubscription(subscription.status)) running.push(subscription)
  }
  return running
})

/**
 * Subscriptions Stripe can still charge that no enrollment uses. Staff create
 * these in the Stripe Dashboard, and the family cannot see them until they are
 * linked. Others outlive a canceled enrollment and should be canceled too. Not
 * cached, so a link, a cancellation, or a new subscription shows right away.
 */
export async function getUnlinkedSubscriptions(): Promise<UnlinkedSubscriptionsData> {
  // Read Stripe before the database: a checkout that finishes in between is
  // then already saved, instead of looking unlinked.
  const running = await listRunningSubscriptions()
  const linkedIds = await getLinkedSubscriptionIds()
  const unlinked = running.filter((subscription) => !linkedIds.has(subscription.id))
  if (!unlinked.length) return { subscriptions: [], enrollments: [] }

  const [productNames, families, teams] = await Promise.all([
    getProductNames(unlinked),
    getFamiliesByCustomerId(unlinked.map((subscription) => getStripeId(subscription.customer))),
    fetchCheerTeams(),
  ])
  const cheerPriceIds = getCheerPriceIds(teams)

  const subscriptions = unlinked.map((subscription): UnlinkedSubscription => {
    const customer = typeof subscription.customer === "string" || subscription.customer.deleted ? null : subscription.customer
    const items = subscription.items.data
    const names = items.map((item) => {
      const product = typeof item.price.product === "string" ? productNames.get(item.price.product) : null
      return product ?? item.price.nickname ?? "Subscription"
    })
    const renewsAt = items[0]?.current_period_end ?? null

    return {
      ...toLinkableSubscription(subscription, cheerPriceIds, families.get(getStripeId(subscription.customer)) ?? null),
      status: subscription.status,
      customerName: customer?.name ?? null,
      customerEmail: customer?.email ?? null,
      productName: [...new Set(names)].join(" + ") || "Subscription",
      amount: items.reduce<number | null>((total, item) =>
        total === null || item.price.unit_amount === null ? null : total + item.price.unit_amount * (item.quantity ?? 1), 0),
      currency: subscription.currency,
      interval: items[0]?.price.recurring?.interval ?? null,
      intervalCount: items[0]?.price.recurring?.interval_count ?? 1,
      discounted: subscription.discounts.length > 0 || items.some((item) => item.discounts.length > 0),
      created: subscription.created,
      renewsAt,
      endsAt: subscription.cancel_at ?? (subscription.cancel_at_period_end ? renewsAt : null),
      paused: Boolean(subscription.pause_collection),
    }
  }).sort((first, second) => second.created - first.created)

  const enrollments = (await getOpenEnrollments(teams)).filter((enrollment) =>
    subscriptions.some((subscription) =>
      checkSubscriptionLink(subscription, enrollment).ok || isLikelyLink(subscription, enrollment)))

  return { subscriptions, enrollments }
}

async function findLinkedEnrollment(subscriptionId: string) {
  const admin = createAdminClient()
  const [classes, cheer] = await Promise.all([
    admin.from("Enrollments").select("enrollment_id").eq("stripe_subscription_id", subscriptionId).limit(1),
    admin.from("CheerEnrollments").select("enrollment_id")
      .or(`tuition_subscription_id.eq.${subscriptionId},fee_subscription_id.eq.${subscriptionId}`).limit(1),
  ])
  if (classes.error || cheer.error) throw new Error((classes.error ?? cheer.error)!.message)

  if (classes.data?.length) return `class enrollment #${classes.data[0].enrollment_id}`
  return cheer.data?.length ? `cheer enrollment #${cheer.data[0].enrollment_id}` : null
}

async function getParentRecord(parentId: string | number | null | undefined, athlete: AthleteRecord | null | undefined) {
  const id = parentId ?? athlete?.parent_id
  if (id == null && !athlete?.user_id) return null

  const query = createAdminClient().from("Parents").select("parent_id,user_id,first_name,last_name,email,stripe_customer_id")
  const { data, error } = await (id != null ? query.eq("parent_id", id) : query.eq("user_id", athlete!.user_id!)).limit(1)
  if (error) throw new Error(error.message)
  return (data?.[0] ?? null) as ParentRecord | null
}

async function getLinkableEnrollment(
  kind: SubscriptionLinkKind,
  enrollmentId: string,
  teams: CheerTeamRecord[]
): Promise<LinkableEnrollment | null> {
  const admin = createAdminClient()

  if (kind === "class") {
    const { data, error } = await admin.from("Enrollments").select(enrollmentSelectWithPayments)
      .eq("enrollment_id", enrollmentId).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return null

    const enrollment = data as EnrollmentRecord
    return toLinkableClassEnrollment(enrollment, await getParentRecord(null, firstRelation(enrollment.Athletes)))
  }

  const { data, error } = await admin.from("CheerEnrollments").select(cheerEnrollmentSelect)
    .eq("enrollment_id", enrollmentId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null

  const enrollment = data as CheerEnrollmentRecord
  const { data: athlete, error: athleteError } = enrollment.athlete_id == null
    ? { data: null, error: null }
    : await admin.from("Athletes").select("athlete_id,user_id,parent_id,first_name,last_name")
        .eq("athlete_id", enrollment.athlete_id).maybeSingle()
  if (athleteError) throw new Error(athleteError.message)

  return toLinkableCheerEnrollment(
    enrollment,
    athlete as AthleteRecord | null,
    teams.find((team) => String(team.team_id) === String(enrollment.team_id)),
    await getParentRecord(enrollment.parent_id, athlete as AthleteRecord | null)
  )
}

/** What the family sees about payment. Never includes the enrollment status. */
function getBillingDetails(status: string, period: ReturnType<typeof getSubscriptionPeriod>) {
  return {
    subscription_status: status,
    current_period_start: period.currentPeriodStart,
    current_period_end: period.currentPeriodEnd,
    payment_status: ["past_due", "unpaid"].includes(status) ? "payment_failed" : null,
  }
}

async function saveClassLink(subscription: Stripe.Subscription, enrollment: LinkableEnrollment & { kind: "class" }) {
  const customerId = getStripeId(subscription.customer)
  const update = createAdminClient()
    .from("Enrollments")
    .update({
      stripe_customer_id: customerId,
      stripe_subscription_id: subscription.id,
      ...getBillingDetails(subscription.status, getSubscriptionPeriod(subscription)),
    })
    .eq("enrollment_id", enrollment.enrollmentId)
    .eq("status", enrollment.status)
    // Only empty billing IDs are filled, even if a webhook saves one meanwhile.
    .is("stripe_subscription_id", null)
    .or("payment_status.is.null,payment_status.neq.payment_not_required")
  const { data, error } = await (enrollment.customerId
    ? update.eq("stripe_customer_id", enrollment.customerId)
    : update.is("stripe_customer_id", null))
    .select("enrollment_id")

  if (error) throw new Error(error.message)
  return Boolean(data?.length)
}

/** `other` is the enrollment's second subscription, when it already has one. */
async function saveCheerLink(
  subscription: Stripe.Subscription,
  enrollment: LinkableEnrollment & { kind: "cheer" },
  role: "tuition" | "fee",
  other: Stripe.Subscription | null
) {
  const customerId = getStripeId(subscription.customer)
  const column = role === "tuition" ? "tuition_subscription_id" : "fee_subscription_id"
  const otherColumn = role === "tuition" ? "fee_subscription_id" : "tuition_subscription_id"
  let details = {}

  // One subscription alone is an incomplete pair, so its status is not saved:
  // the enrollment would otherwise look fully paid.
  if (other) {
    const [tuition, fee] = role === "tuition" ? [subscription, other] : [other, subscription]
    details = getBillingDetails(getCombinedSubscriptionStatus(tuition, fee), getSubscriptionPeriod(tuition))
  }

  let update = createAdminClient()
    .from("CheerEnrollments")
    .update({ stripe_customer_id: customerId, [column]: subscription.id, ...details })
    .eq("enrollment_id", enrollment.enrollmentId)
    .eq("status", enrollment.status)
    // Only empty billing IDs are filled, even if a webhook saves one meanwhile.
    .is(column, null)
  update = other ? update.eq(otherColumn, other.id) : update.is(otherColumn, null)
  update = enrollment.customerId
    ? update.eq("stripe_customer_id", enrollment.customerId)
    : update.is("stripe_customer_id", null)
  const { data, error } = await update.select("enrollment_id")

  if (error) throw new Error(error.message)
  return Boolean(data?.length)
}

/** Null when Stripe has no such subscription. */
export async function retrieveSubscription(subscriptionId: string, params?: Stripe.SubscriptionRetrieveParams) {
  try {
    return await getStripe().subscriptions.retrieve(subscriptionId, params)
  } catch (error) {
    if (isMissingResource(error)) return null
    throw error
  }
}

export type LinkSubscriptionResult =
  | { ok: false; message: string }
  | {
      ok: true
      role: SubscriptionLinkRole
      complete: boolean
      customerId: string
      /** "failed" means the enrollment was linked but this last step was not. */
      parentCustomer: "saved" | "unchanged" | "failed"
    }

/**
 * Saves a running subscription on an enrollment that has none. It never
 * replaces a billing ID, and it leaves the enrollment's status alone.
 */
export async function linkSubscriptionToEnrollment({
  subscriptionId,
  kind,
  enrollmentId,
}: {
  subscriptionId: string
  kind: SubscriptionLinkKind
  enrollmentId: string
}): Promise<LinkSubscriptionResult> {
  const subscription = await retrieveSubscription(subscriptionId)
  if (!subscription) return { ok: false, message: "This subscription was not found in Stripe." }

  if (isEndedSubscription(subscription.status)) {
    return { ok: false, message: "This subscription has ended in Stripe, so there is nothing to link." }
  }

  const linkedTo = await findLinkedEnrollment(subscription.id)
  if (linkedTo) {
    return { ok: false, message: `This subscription is already linked to ${linkedTo}.` }
  }

  const customerId = getStripeId(subscription.customer)
  const [teams, families] = await Promise.all([fetchCheerTeams(), getFamiliesByCustomerId([customerId])])
  const enrollment = await getLinkableEnrollment(kind, enrollmentId, teams)
  if (!enrollment) return { ok: false, message: "This enrollment was not found." }

  const check = checkSubscriptionLink(
    toLinkableSubscription(subscription, getCheerPriceIds(teams), families.get(customerId) ?? null),
    enrollment
  )
  if (!check.ok) return check

  let other: Stripe.Subscription | null = null
  if (enrollment.kind === "cheer" && check.complete) {
    const otherId = check.role === "fee" ? enrollment.tuitionSubscriptionId : enrollment.feeSubscriptionId
    other = await retrieveSubscription(otherId!)
    // The pair would count as canceled and ask the family to pay again.
    if (!other || isEndedSubscription(other.status)) {
      return {
        ok: false,
        message: `This enrollment's saved ${check.role === "fee" ? "tuition" : "fee"} subscription has ended. Set the enrollment to Approved again to clear it, then link this one.`,
      }
    }
  }

  // A Checkout page left open would start a second subscription.
  await expireOpenCheckouts(customerId, kind, enrollmentId)

  const saved = enrollment.kind === "class"
    ? await saveClassLink(subscription, enrollment)
    : await saveCheerLink(subscription, enrollment, check.role === "fee" ? "fee" : "tuition", other)
  if (!saved) {
    return { ok: false, message: "This enrollment changed while linking. Refresh the page and try again." }
  }

  let parentCustomer: "saved" | "unchanged" | "failed" = "unchanged"
  if (enrollment.parentId && !enrollment.parentCustomerId) {
    const { data, error } = await createAdminClient()
      .from("Parents")
      .update({ stripe_customer_id: customerId })
      .eq("parent_id", enrollment.parentId)
      .is("stripe_customer_id", null)
      .select("parent_id")

    if (error) console.error("[linkSubscriptionToEnrollment] The family's Stripe customer could not be saved.", { enrollmentId, customerId, error })
    parentCustomer = error ? "failed" : data?.length ? "saved" : "unchanged"
  }

  return { ok: true, role: check.role, complete: check.complete, customerId, parentCustomer }
}

export type CancelUnlinkedSubscriptionResult =
  | { ok: false; message: string }
  | { ok: true; customerId: string; customerName: string | null; previousStatus: string }

/**
 * Ends a running subscription that no enrollment uses. A linked one is refused:
 * its enrollment has to change with it, and cheer bills in pairs.
 */
export async function cancelUnlinkedSubscription(subscriptionId: string): Promise<CancelUnlinkedSubscriptionResult> {
  const subscription = await retrieveSubscription(subscriptionId, { expand: ["customer"] })
  if (!subscription) return { ok: false, message: "This subscription was not found in Stripe." }

  if (isEndedSubscription(subscription.status)) {
    return { ok: false, message: "This subscription has already ended in Stripe. Refresh the page to update the list." }
  }

  // Someone may have linked it since the page loaded.
  const linkedTo = await findLinkedEnrollment(subscription.id)
  if (linkedTo) {
    return { ok: false, message: `This subscription is now linked to ${linkedTo}, so it was not canceled. Refresh the page to update the list.` }
  }

  await cancelSubscriptionNow(subscription)

  const { customer } = subscription
  return {
    ok: true,
    customerId: getStripeId(customer),
    customerName: typeof customer === "string" || customer.deleted ? null : customer.name ?? customer.email,
    previousStatus: subscription.status,
  }
}
