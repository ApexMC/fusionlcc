/**
 * Moves the gym's subscriptions onto the platform so the 1.5% application fee
 * is actually collected.
 *
 * Stripe only pays an application fee to the Connect application that created
 * the subscription. Subscriptions the gym made directly in its own Dashboard
 * (subscription.application === null) never pay the platform, whatever their
 * application_fee_percent says. This script replaces each of them with a copy
 * created through the platform, then ends the original.
 *
 * Per subscription, in this order:
 *   1. Create the copy with the platform key on the gym's account: same
 *      customer, prices, quantities, tax rates, payment method, metadata and
 *      discounts; application_fee_percent 1.5; billing_cycle_anchor at the old
 *      subscription's current period end; proration_behavior none. Its first
 *      invoice is $0, so nobody is charged now.
 *   2. Check the copy: active, fee 1.5, same items, first invoice $0, and its
 *      next invoice has the same total and date as the old one's would have.
 *      If anything differs, the copy is canceled and the run stops.
 *   3. Point every Enrollments / CheerEnrollments row at the copy. The webhook
 *      ignores events for a subscription an enrollment has moved on from, so
 *      this must happen before step 4.
 *   4. End the old subscription without proration, refund or final invoice.
 *
 * Every write is appended to migration-logs/<run>.jsonl first as "intent" and
 * then as "done", so a crash can be resumed and every change can be undone.
 *
 * Usage (from the repo root, Node 22.18+ / 24):
 *   node --env-file=.env.local scripts/migrate-platform-subscriptions.mts plan
 *   node --env-file=.env.local scripts/migrate-platform-subscriptions.mts migrate --only sub_123
 *   node --env-file=.env.local scripts/migrate-platform-subscriptions.mts migrate --only sub_123 --live
 *   node --env-file=.env.local scripts/migrate-platform-subscriptions.mts migrate --live
 *   node --env-file=.env.local scripts/migrate-platform-subscriptions.mts verify --log migration-logs/<run>.jsonl
 *   node --env-file=.env.local scripts/migrate-platform-subscriptions.mts undo --log migration-logs/<run>.jsonl [--live]
 *
 * Nothing is written to Stripe or the database without --live.
 *
 * Options:
 *   --live                    Make the changes. Without it, every command is a dry run.
 *   --only sub_a,sub_b        Only these old subscriptions (repeatable).
 *   --limit N                 Migrate at most N subscriptions (soonest renewal first).
 *   --cancel now|period-end   How to end the old subscription (default: now).
 *                             now: cancel immediately, no proration or invoice. Families
 *                               see one active subscription. A canceled subscription
 *                               cannot be restored, so undo keeps the copy.
 *                             period-end: set cancel_at_period_end. Fully undoable until
 *                               it renews, but families see "Cancellation scheduled" on
 *                               the old one until then.
 *   --skip-unlinked           Leave alone subscriptions no enrollment in the site uses.
 *   --min-lead-minutes N      Skip subscriptions renewing within N minutes (default 120).
 *   --platform-application ca_x
 *                             The platform's Connect application ID. Found automatically
 *                             when exactly one application created subscriptions here.
 *   --yes                     Do not ask for confirmation before a live run.
 */

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createInterface } from "node:readline/promises"

import { createClient } from "@supabase/supabase-js"
import Stripe from "stripe"

const FEE_PERCENT = 1.5
const LOG_DIR = "migration-logs"
const MIGRATED_FROM = "migrated_from_subscription"
const MIGRATED_TO = "migrated_to_subscription"
const ENDED = new Set(["canceled", "incomplete_expired"])

// ---------------------------------------------------------------- arguments

const argv = process.argv.slice(2)
const command = argv[0] && !argv[0].startsWith("--") ? argv[0] : "plan"

function flag(name: string) {
  return argv.includes(`--${name}`)
}

function option(name: string) {
  const values: string[] = []
  argv.forEach((arg, index) => {
    if (arg === `--${name}` && argv[index + 1]) values.push(argv[index + 1])
    else if (arg.startsWith(`--${name}=`)) values.push(arg.slice(name.length + 3))
  })
  return values
}

const live = flag("live")
const only = new Set(option("only").flatMap((value) => value.split(",")).map((id) => id.trim()).filter(Boolean))
const limit = option("limit")[0] ? Number(option("limit")[0]) : Infinity
const cancelMode = (option("cancel")[0] ?? "now") as "now" | "period-end"
const skipUnlinked = flag("skip-unlinked")
const minLeadSeconds = Number(option("min-lead-minutes")[0] ?? 120) * 60
const logPath = option("log")[0]

if (!["plan", "migrate", "verify", "undo"].includes(command)) fail(`Unknown command "${command}".`)
if (!["now", "period-end"].includes(cancelMode)) fail("--cancel must be now or period-end.")
if (!(limit > 0)) fail("--limit must be a positive number.")
if ((command === "verify" || command === "undo") && !logPath) fail(`${command} needs --log migration-logs/<run>.jsonl`)
if (command === "plan" && live) fail("plan never changes anything. Use migrate --live.")

function fail(message: string): never {
  console.error(`\n✖ ${message}`)
  process.exit(1)
}

// ---------------------------------------------------------------- clients

const secretKey = process.env.STRIPE_SECRET_KEY?.trim()
const accountId = process.env.STRIPE_CONNECTED_ACCOUNT_ID?.trim()
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

if (!secretKey || !accountId) fail("STRIPE_SECRET_KEY and STRIPE_CONNECTED_ACCOUNT_ID must be set.")
if (!supabaseUrl || !serviceRoleKey) fail("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.")

const platform = new Stripe(secretKey, { maxNetworkRetries: 3 })
const stripe = new Stripe(secretKey, { stripeAccount: accountId, maxNetworkRetries: 3 })
const db = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })

// ---------------------------------------------------------------- helpers

const stamp = new Date().toISOString().replace(/[:.]/g, "-")
const runLog = `${LOG_DIR}/${command}-${live ? "live" : "dry"}-${stamp}.jsonl`

function log(entry: Record<string, unknown>) {
  if (!live) return
  mkdirSync(LOG_DIR, { recursive: true })
  appendFileSync(runLog, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`)
}

function id(value: string | { id: string } | null | undefined) {
  return !value ? null : typeof value === "string" ? value : value.id
}

function date(unix: number | null | undefined) {
  return unix ? new Date(unix * 1000).toISOString().replace(".000Z", "Z") : "—"
}

function money(cents: number | null | undefined, currency = "usd") {
  if (cents === null || cents === undefined) return "—"
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100)
}

function periodEnd(subscription: Stripe.Subscription) {
  const ends = [...new Set(subscription.items.data.map((item) => item.current_period_end))]
  return ends.length === 1 ? ends[0] : null
}

function periodStart(subscription: Stripe.Subscription) {
  return subscription.items.data[0]?.current_period_start ?? null
}

function iso(unix: number | null) {
  return unix ? new Date(unix * 1000).toISOString() : null
}

async function confirm(prompt: string, expected: string) {
  if (flag("yes")) return
  if (!process.stdin.isTTY) fail("Not an interactive terminal. Re-run with --yes to confirm.")
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(`\n${prompt}\nType "${expected}" to continue: `)
  rl.close()
  if (answer.trim() !== expected) fail("Not confirmed. Nothing was changed.")
}

// ---------------------------------------------------------------- database

type EnrollmentRow = {
  enrollment_id: number | string
  athlete_id: number | string | null
  parent_id: number | string | null
  status: string | null
  payment_status: string | null
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  subscription_status: string | null
  current_period_start: string | null
  current_period_end: string | null
}

type CheerRow = {
  enrollment_id: number | string
  athlete_id: number | string | null
  parent_id: number | string | null
  status: string | null
  payment_status: string | null
  stripe_customer_id: string | null
  tuition_subscription_id: string | null
  fee_subscription_id: string | null
}

const enrollmentColumns =
  "enrollment_id,athlete_id,parent_id,status,payment_status,stripe_customer_id,stripe_subscription_id,subscription_status,current_period_start,current_period_end"
const cheerColumns =
  "enrollment_id,athlete_id,parent_id,status,payment_status,stripe_customer_id,tuition_subscription_id,fee_subscription_id"

async function fetchAll<T>(table: string, columns: string, filter: string) {
  const rows: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(columns).or(filter).order("enrollment_id").range(from, from + 999)
    if (error) fail(`Reading ${table}: ${error.message}`)
    rows.push(...((data ?? []) as T[]))
    if (!data || data.length < 1000) return rows
  }
}

async function loadDatabase() {
  const [enrollments, cheer] = await Promise.all([
    fetchAll<EnrollmentRow>("Enrollments", enrollmentColumns, "stripe_subscription_id.not.is.null"),
    fetchAll<CheerRow>("CheerEnrollments", cheerColumns, "tuition_subscription_id.not.is.null,fee_subscription_id.not.is.null"),
  ])
  const parentIds = [...new Set([...enrollments, ...cheer].map((row) => row.parent_id).filter((value) => value !== null))]
  const parents = new Map<string, string>()
  for (let index = 0; index < parentIds.length; index += 200) {
    const { data, error } = await db.from("Parents").select("parent_id,first_name,last_name").in("parent_id", parentIds.slice(index, index + 200))
    if (error) fail(`Reading Parents: ${error.message}`)
    for (const parent of data ?? []) {
      parents.set(String(parent.parent_id), [parent.first_name, parent.last_name].filter(Boolean).join(" ") || `parent ${parent.parent_id}`)
    }
  }
  return { enrollments, cheer, parents }
}

type Database = Awaited<ReturnType<typeof loadDatabase>>

function linksFor(data: Database, subscriptionId: string) {
  return {
    enrollments: data.enrollments.filter((row) => row.stripe_subscription_id === subscriptionId),
    tuition: data.cheer.filter((row) => row.tuition_subscription_id === subscriptionId),
    fee: data.cheer.filter((row) => row.fee_subscription_id === subscriptionId),
  }
}

type Links = ReturnType<typeof linksFor>

function linkCount(links: Links) {
  return links.enrollments.length + links.tuition.length + links.fee.length
}

function describeLinks(data: Database, links: Links) {
  const parts = [
    ...links.enrollments.map((row) => `class enrollment ${row.enrollment_id} (${row.status}, ${data.parents.get(String(row.parent_id)) ?? "no parent"})`),
    ...links.tuition.map((row) => `cheer enrollment ${row.enrollment_id} tuition (${row.status}, ${data.parents.get(String(row.parent_id)) ?? "no parent"})`),
    ...links.fee.map((row) => `cheer enrollment ${row.enrollment_id} fee (${row.status}, ${data.parents.get(String(row.parent_id)) ?? "no parent"})`),
  ]
  return parts.length ? parts.join("; ") : "not linked to any enrollment in the site"
}

// ---------------------------------------------------------------- stripe

async function checkKeys() {
  const me = await platform.accounts.retrieveCurrent()
  if (me.id === accountId) fail("STRIPE_SECRET_KEY is the gym's own key. Use the platform's secret key.")
  const gym = await platform.accounts.retrieve(accountId!)
  const mode = secretKey!.startsWith("sk_live") || secretKey!.startsWith("rk_live") ? "LIVE" : "TEST"
  console.log(`Stripe ${mode} mode · platform ${me.id} · gym ${gym.id}${gym.business_profile?.name ? ` (${gym.business_profile.name})` : ""}`)
}

async function listSubscriptions() {
  const all: Stripe.Subscription[] = []
  for await (const subscription of stripe.subscriptions.list({ status: "all", limit: 100 })) all.push(subscription)
  return all
}

function platformApplication(all: Stripe.Subscription[]) {
  const given = option("platform-application")[0]
  if (given) return given
  const found = [...new Set(all.map((subscription) => id(subscription.application)).filter(Boolean))] as string[]
  if (found.length === 1) return found[0]
  if (!found.length) fail("No subscription here was created by an application, so the platform's application ID is unknown. Pass --platform-application ca_...")
  fail(`Subscriptions were created by several applications (${found.join(", ")}). Pass --platform-application with the platform's.`)
}

const couponCache = new Map<string, Stripe.Coupon | null>()

async function coupon(couponId: string) {
  if (!couponCache.has(couponId)) {
    try {
      couponCache.set(couponId, await stripe.coupons.retrieve(couponId))
    } catch {
      couponCache.set(couponId, null)
    }
  }
  return couponCache.get(couponId)!
}

function discountCoupon(discount: string | Stripe.Discount) {
  return typeof discount === "string" ? null : id(discount.source?.coupon)
}

async function retrieveFull(subscriptionId: string) {
  return stripe.subscriptions.retrieve(subscriptionId, {
    expand: ["discounts", "items.data.discounts", "latest_invoice", "customer"],
  })
}

/**
 * Finds a copy an earlier run already created, so a re-run never makes two,
 * and counts copies that were canceled because they did not match.
 */
async function findCopies(old: Stripe.Subscription) {
  let running: Stripe.Subscription | null = null
  let canceled = 0
  for await (const subscription of stripe.subscriptions.list({ customer: id(old.customer)!, status: "all", limit: 100 })) {
    if (subscription.metadata?.[MIGRATED_FROM] !== old.id) continue
    if (ENDED.has(subscription.status)) canceled++
    else running ??= subscription
  }
  return { running, canceled }
}

async function findReplacement(old: Stripe.Subscription) {
  return (await findCopies(old)).running
}

// ---------------------------------------------------------------- planning

type Plan = {
  old: Stripe.Subscription
  links: Links
  linkText: string
  renewsAt: number
  params?: Stripe.SubscriptionCreateParams
  problems: string[]
  warnings: string[]
  nextInvoice?: { total: number; currency: string; periodStart: number | null }
  firstInvoiceTotal?: number | null
  copyRenewalTotal?: number
}

async function buildPlan(old: Stripe.Subscription, data: Database, platformApp: string): Promise<Plan> {
  const problems: string[] = []
  const warnings: string[] = []
  const links = linksFor(data, old.id)
  const linkText = describeLinks(data, links)
  const renewsAt = periodEnd(old) ?? 0
  const now = Math.floor(Date.now() / 1000)
  const customer = old.customer as Stripe.Customer | Stripe.DeletedCustomer

  // Stripe state
  const application = id(old.application)
  if (application && application !== platformApp) problems.push(`created by another application (${application})`)
  if (old.status !== "active") problems.push(`status is ${old.status}`)
  if (old.cancel_at_period_end || old.cancel_at) problems.push(`set to cancel on ${date(old.cancel_at ?? renewsAt)}`)
  if (old.pause_collection) problems.push("payment collection is paused")
  if (old.schedule) problems.push("controlled by a subscription schedule")
  if (old.pending_update) problems.push("has a pending update")
  if (old.trial_end && old.trial_end > now) problems.push("is in a trial")
  if (old.collection_method !== "charge_automatically") problems.push(`collection method is ${old.collection_method}`)
  if (old.billing_thresholds) problems.push("has billing thresholds")
  if ("deleted" in customer && customer.deleted) problems.push("customer is deleted")
  if (!renewsAt) problems.push("items renew on different dates")
  else if (renewsAt - now < minLeadSeconds) problems.push(`renews too soon (${date(renewsAt)})`)

  const latestInvoice = old.latest_invoice as Stripe.Invoice | null
  if (latestInvoice && ["draft", "open", "uncollectible"].includes(latestInvoice.status ?? "")) {
    problems.push(`latest invoice ${latestInvoice.id} is ${latestInvoice.status} (${money(latestInvoice.amount_remaining, latestInvoice.currency)} unpaid)`)
  }

  const customerDefault = "deleted" in customer && customer.deleted
    ? null
    : id((customer as Stripe.Customer).invoice_settings?.default_payment_method) ?? id((customer as Stripe.Customer).default_source)
  if (!id(old.default_payment_method) && !id(old.default_source) && !customerDefault) problems.push("no saved payment method on the subscription or customer")

  for (const item of old.items.data) {
    const price = item.price
    if (!price.active) problems.push(`price ${price.id} is archived (a new subscription cannot use it)`)
    if (!price.recurring) problems.push(`price ${price.id} is not recurring`)
    else if (price.recurring.usage_type === "metered") problems.push(`price ${price.id} is metered`)
    if (item.billing_thresholds) problems.push(`item ${item.id} has billing thresholds`)
  }

  // Discounts: only "forever" coupons copy exactly. A repeating or one-time
  // coupon would start over on the copy and change what the family pays.
  const subscriptionCoupons: string[] = []
  for (const discount of old.discounts ?? []) {
    const couponId = discountCoupon(discount)
    if (!couponId) { problems.push("has a discount that is not a coupon"); continue }
    subscriptionCoupons.push(couponId)
  }
  const itemCoupons = new Map<string, string[]>()
  for (const item of old.items.data) {
    const ids: string[] = []
    for (const discount of item.discounts ?? []) {
      const couponId = discountCoupon(discount)
      if (!couponId) { problems.push(`item ${item.id} has a discount that is not a coupon`); continue }
      ids.push(couponId)
    }
    itemCoupons.set(item.id, ids)
  }
  for (const couponId of [...subscriptionCoupons, ...[...itemCoupons.values()].flat()]) {
    const found = await coupon(couponId)
    if (!found) problems.push(`coupon ${couponId} no longer exists`)
    else if (!found.valid) problems.push(`coupon ${couponId} is no longer valid`)
    else if (found.duration !== "forever") problems.push(`coupon ${couponId} lasts ${found.duration === "once" ? "once" : `${found.duration_in_months} months`}, so it would restart on a copy`)
  }

  if (old.automatic_tax?.enabled && old.automatic_tax.liability?.type === "account") problems.push("automatic tax is owed by another account")
  if (old.payment_settings?.payment_method_options) warnings.push("payment_method_options are not copied")
  if (old.billing_cycle_anchor && renewsAt && new Date(old.billing_cycle_anchor * 1000).getUTCDate() !== new Date(renewsAt * 1000).getUTCDate()) {
    warnings.push(`anchor day moves from the ${new Date(old.billing_cycle_anchor * 1000).getUTCDate()} to the ${new Date(renewsAt * 1000).getUTCDate()} (short month)`)
  }

  // Site database
  if (skipUnlinked && !linkCount(links)) problems.push("not linked to any enrollment (--skip-unlinked)")
  const customerId = id(old.customer)
  for (const row of [...links.enrollments, ...links.tuition, ...links.fee]) {
    if (row.payment_status === "payment_not_required") problems.push(`enrollment ${row.enrollment_id} is marked payment_not_required (the webhook would cancel a copy)`)
    if (["canceled", "cancelled", "denied"].includes(row.status?.toLowerCase() ?? "")) problems.push(`enrollment ${row.enrollment_id} is ${row.status} but its subscription still bills`)
    if (row.stripe_customer_id && row.stripe_customer_id !== customerId) problems.push(`enrollment ${row.enrollment_id} belongs to Stripe customer ${row.stripe_customer_id}`)
  }
  const role = old.metadata?.subscription_role
  if (role === "tuition" && links.fee.length) problems.push("metadata says tuition but the site saves it as a fee")
  if (role === "fee" && links.tuition.length) problems.push("metadata says fee but the site saves it as tuition")
  const classId = old.metadata?.enrollment_kind === "cheer" ? null : old.metadata?.enrollment_id
  if (classId && !links.enrollments.some((row) => String(row.enrollment_id) === classId)) {
    problems.push(`metadata names class enrollment ${classId}, which does not use this subscription`)
  }
  const cheerId = old.metadata?.cheer_enrollment_id
  if (cheerId && ![...links.tuition, ...links.fee].some((row) => String(row.enrollment_id) === cheerId)) {
    problems.push(`metadata names cheer enrollment ${cheerId}, which does not use this subscription`)
  }

  const plan: Plan = { old, links, linkText, renewsAt, problems, warnings }
  if (problems.length) return plan

  plan.params = {
    customer: customerId!,
    items: old.items.data.map((item) => ({
      price: item.price.id,
      quantity: item.quantity ?? 1,
      ...(item.tax_rates?.length ? { tax_rates: item.tax_rates.map((rate) => rate.id) } : {}),
      ...(itemCoupons.get(item.id)?.length ? { discounts: itemCoupons.get(item.id)!.map((couponId) => ({ coupon: couponId })) } : {}),
      ...(Object.keys(item.metadata ?? {}).length ? { metadata: item.metadata } : {}),
    })),
    application_fee_percent: FEE_PERCENT,
    billing_cycle_anchor: renewsAt,
    proration_behavior: "none",
    collection_method: "charge_automatically",
    off_session: true,
    ...(id(old.default_payment_method) ? { default_payment_method: id(old.default_payment_method)! } : {}),
    ...(id(old.default_source) ? { default_source: id(old.default_source)! } : {}),
    ...(old.default_tax_rates?.length ? { default_tax_rates: old.default_tax_rates.map((rate) => rate.id) } : {}),
    ...(old.automatic_tax?.enabled ? { automatic_tax: { enabled: true } } : {}),
    ...(subscriptionCoupons.length ? { discounts: subscriptionCoupons.map((couponId) => ({ coupon: couponId })) } : {}),
    ...(old.description ? { description: old.description } : {}),
    ...(old.payment_settings?.payment_method_types?.length || old.payment_settings?.save_default_payment_method
      ? {
          payment_settings: {
            ...(old.payment_settings.payment_method_types?.length
              ? { payment_method_types: old.payment_settings.payment_method_types as Stripe.SubscriptionCreateParams.PaymentSettings.PaymentMethodType[] }
              : {}),
            ...(old.payment_settings.save_default_payment_method
              ? { save_default_payment_method: old.payment_settings.save_default_payment_method }
              : {}),
          },
        }
      : {}),
    metadata: { ...old.metadata, [MIGRATED_FROM]: old.id },
  }

  // What the old subscription will charge at renewal, and what the copy's
  // first invoice would be. Both are read-only previews.
  try {
    const next = await stripe.invoices.createPreview({ customer: customerId!, subscription: old.id })
    plan.nextInvoice = { total: next.total, currency: next.currency, periodStart: firstLinePeriodStart(next) }
  } catch (error) {
    warnings.push(`could not preview the renewal invoice: ${(error as Error).message}`)
  }
  try {
    // A preview's top-level discounts reach only an invoice made today, not
    // the first renewal shown here. With one item, a subscription coupon and
    // an item coupon give the same total, so preview it on the item. With
    // several items the live run checks the real copy's renewal instead.
    const previewItems = (plan.params.items ?? []).map((item) => ({ ...item })) as Stripe.InvoiceCreatePreviewParams.SubscriptionDetails.Item[]
    if (plan.params.discounts) {
      if (previewItems.length === 1) {
        previewItems[0].discounts = [...((previewItems[0].discounts || []) as Stripe.InvoiceCreatePreviewParams.SubscriptionDetails.Item.Discount[]), ...(plan.params.discounts as Stripe.InvoiceCreatePreviewParams.SubscriptionDetails.Item.Discount[])]
      } else {
        warnings.push("the copy's discount can only be checked after it is created (several items)")
      }
    }
    const first = await stripe.invoices.createPreview({
      customer: customerId!,
      ...(plan.params.automatic_tax ? { automatic_tax: { enabled: true } } : {}),
      subscription_details: {
        items: previewItems,
        billing_cycle_anchor: renewsAt,
        proration_behavior: "none",
        ...(plan.params.default_tax_rates ? { default_tax_rates: plan.params.default_tax_rates } : {}),
      },
    })
    // With proration_behavior none, Stripe makes no invoice until the anchor,
    // so the preview is the copy's first renewal. A line starting before the
    // anchor would be a charge today.
    const firstStart = firstLinePeriodStart(first)
    if (firstStart === null) {
      warnings.push("could not tell when the copy's first invoice starts")
    } else if (firstStart < renewsAt - 60) {
      plan.firstInvoiceTotal = first.total
      if (first.total !== 0) problems.push(`the copy would charge ${money(first.total, first.currency)} today for ${date(firstStart)} onward`)
    } else {
      plan.firstInvoiceTotal = 0
      plan.copyRenewalTotal = first.total
      const estimated = Boolean(plan.params.discounts) && previewItems.length > 1
      if (plan.nextInvoice && first.total !== plan.nextInvoice.total && !estimated) {
        problems.push(`the copy would renew for ${money(first.total, first.currency)} but the old one renews for ${money(plan.nextInvoice.total, plan.nextInvoice.currency)}`)
      }
    }
  } catch (error) {
    warnings.push(`could not preview the copy's first invoice: ${(error as Error).message}`)
  }
  if (problems.length) delete plan.params
  return plan
}

function firstLinePeriodStart(invoice: Stripe.Invoice) {
  const starts = invoice.lines.data.map((line) => line.period?.start).filter((value): value is number => Boolean(value))
  return starts.length ? Math.min(...starts) : null
}

function printPlan(plan: Plan, index: number) {
  const { old } = plan
  const items = old.items.data.map((item) => `${item.quantity ?? 1} × ${item.price.nickname ?? item.price.id} @ ${money(item.price.unit_amount, item.price.currency)}/${item.price.recurring?.interval}`).join(", ")
  console.log(`\n${index}. ${old.id} · customer ${id(old.customer)} · ${plan.linkText}`)
  console.log(`   items: ${items}`)
  console.log(`   renews ${date(plan.renewsAt)}${plan.nextInvoice ? ` for ${money(plan.nextInvoice.total, plan.nextInvoice.currency)}` : ""}`)
  if (plan.problems.length) {
    console.log(`   SKIP: ${plan.problems.join("; ")}`)
  } else {
    const p = plan.params!
    console.log(`   1. create subscription through the platform: application_fee_percent ${p.application_fee_percent}, billing_cycle_anchor ${date(p.billing_cycle_anchor as number)}, proration_behavior none`)
    console.log(`      payment method: ${p.default_payment_method ?? p.default_source ?? "customer default"}; discounts: ${[p.discounts, ...p.items!.map((item) => item.discounts)].flatMap((list) => (Array.isArray(list) ? list : []) as { coupon?: string }[]).map((discount) => discount.coupon).join(", ") || "none"}; charged today ${plan.firstInvoiceTotal === undefined ? "not previewed" : money(plan.firstInvoiceTotal)}; first renewal ${plan.copyRenewalTotal === undefined ? "not previewed" : money(plan.copyRenewalTotal)}`)
    const updates = [
      ...plan.links.enrollments.map((row) => `Enrollments ${row.enrollment_id}.stripe_subscription_id`),
      ...plan.links.tuition.map((row) => `CheerEnrollments ${row.enrollment_id}.tuition_subscription_id`),
      ...plan.links.fee.map((row) => `CheerEnrollments ${row.enrollment_id}.fee_subscription_id`),
    ]
    console.log(`   2. database: ${updates.length ? `set ${updates.join(", ")} → new subscription` : "nothing to update"}`)
    console.log(`   3. ${cancelMode === "now" ? "cancel the old subscription now (no proration, no invoice)" : "set the old subscription to cancel at period end"}`)
  }
  for (const warning of plan.warnings) console.log(`   note: ${warning}`)
}

// ---------------------------------------------------------------- migrating

class StopRun extends Error {}

function sameItems(a: Stripe.Subscription, b: Stripe.Subscription) {
  const key = (s: Stripe.Subscription) => s.items.data.map((item) => `${item.price.id}×${item.quantity ?? 1}`).sort().join(",")
  return key(a) === key(b)
}

async function migrateOne(plan: Plan, platformApp: string) {
  const old = plan.old
  const params = plan.params!

  // 1. Create the copy (or reuse the one an interrupted run made).
  const copies = await findCopies(old)
  let created = copies.running
  if (created) {
    console.log(`   found the copy from an earlier run: ${created.id}`)
  } else {
    // The key changes after a canceled attempt so a retry is not handed the
    // canceled copy back; it stays the same for a retry of a lost request.
    log({ step: "create", phase: "intent", old: old.id, params })
    created = await stripe.subscriptions.create(params, { idempotencyKey: `fusionlcc-platform-migration:${old.id}:${plan.renewsAt}:${copies.canceled}` })
    log({ step: "create", phase: "done", old: old.id, new: created.id })
    console.log(`   created ${created.id}`)
  }

  // 2. Check it before touching anything else.
  const copy = await stripe.subscriptions.retrieve(created.id, { expand: ["latest_invoice"] })
  const firstInvoice = copy.latest_invoice as Stripe.Invoice | null
  const issues: string[] = []
  if (copy.status !== "active") issues.push(`status is ${copy.status}`)
  if (copy.application_fee_percent !== FEE_PERCENT) issues.push(`application_fee_percent is ${copy.application_fee_percent}`)
  if (id(copy.application) !== platformApp) issues.push(`application is ${id(copy.application)}`)
  if (!sameItems(old, copy)) issues.push("items differ")
  if (periodEnd(copy) !== plan.renewsAt) issues.push(`renews ${date(periodEnd(copy))}, expected ${date(plan.renewsAt)}`)
  if (firstInvoice && firstInvoice.amount_due !== 0) issues.push(`first invoice ${firstInvoice.id} is ${money(firstInvoice.amount_due, firstInvoice.currency)}`)
  if (plan.nextInvoice) {
    const next = await stripe.invoices.createPreview({ customer: id(copy.customer)!, subscription: copy.id })
    if (next.total !== plan.nextInvoice.total) issues.push(`next invoice is ${money(next.total, next.currency)}, old one would be ${money(plan.nextInvoice.total, plan.nextInvoice.currency)}`)
    const start = firstLinePeriodStart(next)
    if (start !== plan.nextInvoice.periodStart) issues.push(`next invoice period starts ${date(start)}, old one ${date(plan.nextInvoice.periodStart)}`)
  }

  if (issues.length) {
    log({ step: "rollback-copy", phase: "intent", old: old.id, new: copy.id, issues })
    await stripe.subscriptions.cancel(copy.id, { prorate: false, invoice_now: false })
    log({ step: "rollback-copy", phase: "done", old: old.id, new: copy.id })
    throw new StopRun(`The copy ${copy.id} of ${old.id} did not match (${issues.join("; ")}). It was canceled; the old subscription is untouched.`)
  }

  await finishFromCopy(plan, copy)
}

async function currentLinks(subscriptionId: string) {
  const [enrollments, cheer] = await Promise.all([
    db.from("Enrollments").select("enrollment_id").eq("stripe_subscription_id", subscriptionId),
    db.from("CheerEnrollments").select("enrollment_id").or(`tuition_subscription_id.eq.${subscriptionId},fee_subscription_id.eq.${subscriptionId}`),
  ])
  if (enrollments.error || cheer.error) throw new StopRun((enrollments.error ?? cheer.error)!.message)
  const rows = [
    ...(enrollments.data ?? []).map((row) => `Enrollments ${row.enrollment_id}`),
    ...(cheer.data ?? []).map((row) => `CheerEnrollments ${row.enrollment_id}`),
  ]
  return rows.length ? rows.join(", ") : null
}

/** Finishes a migration an earlier run started but did not complete. */
async function resumeOne(old: Stripe.Subscription, copyId: string | null, data: Database, platformApp: string) {
  const links = linksFor(data, old.id)
  if ((ENDED.has(old.status) || old.cancel_at_period_end) && !linkCount(links)) return "done"
  const copy = copyId ? await stripe.subscriptions.retrieve(copyId) : await findReplacement(old)
  console.log(`\n↻ ${old.id} was partly migrated to ${copy?.id ?? copyId ?? "an unknown copy"}; finishing it`)
  if (!copy || copy.status !== "active" || id(copy.application) !== platformApp || copy.application_fee_percent !== FEE_PERCENT || !sameItems(old, copy)) {
    throw new StopRun(`The copy of ${old.id} is missing, not active, or does not match. Check it by hand.`)
  }
  await finishFromCopy({ old, links, linkText: describeLinks(data, links), renewsAt: periodEnd(copy) ?? 0, problems: [], warnings: [] }, copy)
  return "resumed"
}

/** Points the site at the checked copy, then ends the old subscription. */
async function finishFromCopy(plan: Plan, copy: Stripe.Subscription) {
  const old = plan.old
  const start = iso(periodStart(copy))
  const end = iso(periodEnd(copy))
  for (const row of plan.links.enrollments) {
    log({ step: "db", phase: "intent", old: old.id, new: copy.id, table: "Enrollments", before: row })
    const { data, error } = await db.from("Enrollments")
      .update({ stripe_subscription_id: copy.id, subscription_status: copy.status, current_period_start: start, current_period_end: end })
      .eq("enrollment_id", row.enrollment_id).eq("stripe_subscription_id", old.id).select(enrollmentColumns)
    if (error) throw new StopRun(`Updating Enrollments ${row.enrollment_id}: ${error.message}`)
    log({ step: "db", phase: "done", old: old.id, new: copy.id, table: "Enrollments", enrollment_id: row.enrollment_id, after: data })
  }
  for (const [column, rows] of [["tuition_subscription_id", plan.links.tuition], ["fee_subscription_id", plan.links.fee]] as const) {
    for (const row of rows) {
      log({ step: "db", phase: "intent", old: old.id, new: copy.id, table: "CheerEnrollments", column, before: row })
      const { data, error } = await db.from("CheerEnrollments")
        .update({ [column]: copy.id })
        .eq("enrollment_id", row.enrollment_id).eq(column, old.id).select(cheerColumns)
      if (error) throw new StopRun(`Updating CheerEnrollments ${row.enrollment_id}: ${error.message}`)
      log({ step: "db", phase: "done", old: old.id, new: copy.id, table: "CheerEnrollments", column, enrollment_id: row.enrollment_id, after: data })
    }
  }

  // The webhook would read the old subscription ending as the family
  // canceling if any enrollment still pointed at it.
  const stillLinked = await currentLinks(old.id)
  if (stillLinked) throw new StopRun(`${old.id} is still saved on ${stillLinked}. Not ending it; check the database and re-run.`)

  if (ENDED.has(old.status) || old.cancel_at_period_end) return
  log({ step: "end-old", phase: "intent", old: old.id, new: copy.id, mode: cancelMode })
  await stripe.subscriptions.update(old.id, {
    metadata: { [MIGRATED_TO]: copy.id },
    ...(cancelMode === "period-end" ? { cancel_at_period_end: true, proration_behavior: "none" as const } : {}),
  })
  if (cancelMode === "now") await stripe.subscriptions.cancel(old.id, { prorate: false, invoice_now: false })
  log({ step: "end-old", phase: "done", old: old.id, new: copy.id, mode: cancelMode })
  console.log(`   database updated · old subscription ${cancelMode === "now" ? "canceled" : "set to cancel at period end"}`)
}

// ---------------------------------------------------------------- commands

async function runPlanOrMigrate() {
  await checkKeys()
  const [all, data] = await Promise.all([listSubscriptions(), loadDatabase()])
  const platformApp = platformApplication(all)
  const running = all.filter((subscription) => !ENDED.has(subscription.status))
  const byPlatform = running.filter((subscription) => id(subscription.application) === platformApp)
  const notByPlatform = running.filter((subscription) => id(subscription.application) !== platformApp)

  // Old subscriptions an earlier run started on: finish them, never copy twice.
  const copyOf = new Map<string, string>()
  for (const subscription of running) {
    const from = subscription.metadata?.[MIGRATED_FROM]
    if (from && id(subscription.application) === platformApp) copyOf.set(from, subscription.id)
  }
  const isStarted = (subscription: Stripe.Subscription) =>
    id(subscription.application) !== platformApp && Boolean(subscription.metadata?.[MIGRATED_TO] || copyOf.has(subscription.id))
  const started = all.filter(isStarted)
  const fresh = notByPlatform.filter((subscription) => !isStarted(subscription))
  const candidates = fresh.filter((subscription) => !only.size || only.has(subscription.id))
  if (only.size) {
    const missing = [...only].filter((wanted) => !candidates.some((subscription) => subscription.id === wanted))
    if (missing.length) console.log(`\nNot found among running subscriptions the platform did not create: ${missing.join(", ")}`)
  }

  console.log(`Platform application ${platformApp}`)
  console.log(`${running.length} running subscriptions: ${byPlatform.length} created by the platform (fee collected), ${notByPlatform.length} not.`)
  if (started.length) {
    const unfinished = started.filter((subscription) => !ENDED.has(subscription.status) && !subscription.cancel_at_period_end)
    console.log(`${started.length} were migrated by an earlier run${unfinished.length ? `; ${unfinished.length} not finished, which a live run completes first: ${unfinished.map((subscription) => subscription.id).join(", ")}` : ""}.`)
  }
  console.log(`Reviewing ${candidates.length}${only.size ? " selected" : ""}…`)

  const plans: Plan[] = []
  for (const subscription of candidates.sort((a, b) => (periodEnd(a) ?? 0) - (periodEnd(b) ?? 0))) {
    plans.push(await buildPlan(await retrieveFull(subscription.id), data, platformApp))
  }

  const ready = plans.filter((plan) => !plan.problems.length).slice(0, limit)
  const skipped = plans.filter((plan) => plan.problems.length)

  console.log("\n================ PLAN ================")
  plans.forEach((plan, index) => printPlan(plan, index + 1))

  console.log("\n================ SUMMARY ================")
  console.log(`Would migrate: ${ready.length}${Number.isFinite(limit) ? ` (limited to ${limit})` : ""}`)
  const byDay = new Map<string, number>()
  for (const plan of ready) byDay.set(date(plan.renewsAt).slice(0, 10), (byDay.get(date(plan.renewsAt).slice(0, 10)) ?? 0) + 1)
  for (const [day, count] of [...byDay].sort()) console.log(`  renewing ${day}: ${count}`)
  const unlinked = ready.filter((plan) => !linkCount(plan.links))
  if (unlinked.length) console.log(`  of which not linked to any enrollment in the site: ${unlinked.length} (${unlinked.map((plan) => plan.old.id).join(", ")})`)
  console.log(`\nSkipped, needs your attention: ${skipped.length}`)
  for (const plan of skipped) console.log(`  ${plan.old.id} · ${id(plan.old.customer)} · ${plan.linkText}\n     ${plan.problems.join("\n     ")}`)

  mkdirSync(LOG_DIR, { recursive: true })
  const planFile = `${LOG_DIR}/plan-${stamp}.json`
  writeFileSync(planFile, JSON.stringify({
    created_at: new Date().toISOString(), account: accountId, platform_application: platformApp, cancel_mode: cancelMode,
    migrate: ready.map((plan) => ({ old: plan.old.id, customer: id(plan.old.customer), links: plan.linkText, renews_at: date(plan.renewsAt), next_invoice: plan.nextInvoice, params: plan.params, warnings: plan.warnings })),
    skipped: skipped.map((plan) => ({ old: plan.old.id, customer: id(plan.old.customer), status: plan.old.status, links: plan.linkText, problems: plan.problems })),
  }, null, 2))
  console.log(`\nPlan saved to ${planFile}`)

  if (command === "plan" || !live) {
    console.log("\nDry run: nothing was changed. Add --live to migrate.")
    return
  }

  if (!ready.length && !started.length) return console.log("\nNothing to migrate.")
  await confirm(
    `This will create ${ready.length} subscription(s) through the platform on ${accountId}, update the site database, and ${cancelMode === "now" ? "cancel" : "schedule cancellation of"} the old ones.`,
    `MIGRATE ${ready.length}`,
  )
  console.log(`\nLogging every change to ${runLog}`)
  log({ step: "run", account: accountId, platform_application: platformApp, cancel_mode: cancelMode, plan_file: planFile })

  let done = 0
  try {
    for (const old of started.filter((subscription) => !only.size || only.has(subscription.id))) {
      const result = await resumeOne(await retrieveFull(old.id), old.metadata?.[MIGRATED_TO] ?? copyOf.get(old.id) ?? null, data, platformApp)
      if (result === "resumed") done++
    }
    for (const [index, plan] of ready.entries()) {
      console.log(`\n[${index + 1}/${ready.length}] ${plan.old.id} · ${plan.linkText}`)
      // Re-read right before changing it: the plan may be minutes old.
      const freshPlan = await buildPlan(await retrieveFull(plan.old.id), await loadDatabaseFor(plan.old.id, data), platformApp)
      if (freshPlan.problems.length) {
        console.log(`   skipped now: ${freshPlan.problems.join("; ")}`)
        log({ step: "skip", old: plan.old.id, problems: freshPlan.problems })
        continue
      }
      await migrateOne(freshPlan, platformApp)
      done++
    }
  } catch (error) {
    log({ step: "stopped", error: (error as Error).message })
    console.error(`\n✖ Stopped after ${done} migration(s): ${(error as Error).message}`)
    console.error(`Log: ${runLog}\nRe-running the same command resumes safely; finished subscriptions are not copied again.`)
    process.exit(1)
  }
  console.log(`\n✔ Migrated ${done}. Log: ${runLog}`)
  console.log(`Check it with: node --env-file=.env.local scripts/migrate-platform-subscriptions.mts verify --log ${runLog}`)
}

/** Fresh database rows for one subscription, merged into the loaded data. */
async function loadDatabaseFor(subscriptionId: string, data: Database): Promise<Database> {
  const [enrollments, cheer] = await Promise.all([
    db.from("Enrollments").select(enrollmentColumns).eq("stripe_subscription_id", subscriptionId),
    db.from("CheerEnrollments").select(cheerColumns).or(`tuition_subscription_id.eq.${subscriptionId},fee_subscription_id.eq.${subscriptionId}`),
  ])
  if (enrollments.error || cheer.error) throw new StopRun((enrollments.error ?? cheer.error)!.message)
  return {
    parents: data.parents,
    enrollments: [...data.enrollments.filter((row) => row.stripe_subscription_id !== subscriptionId), ...((enrollments.data ?? []) as unknown as EnrollmentRow[])],
    cheer: [...data.cheer.filter((row) => row.tuition_subscription_id !== subscriptionId && row.fee_subscription_id !== subscriptionId), ...((cheer.data ?? []) as unknown as CheerRow[])],
  }
}

type LogEntry = Record<string, unknown> & { step: string; phase?: string; old?: string; new?: string }

function readLog(path: string) {
  const entries = readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as LogEntry)
  const migrations = new Map<string, { old: string; new?: string; db: LogEntry[]; ended?: string; rolledBack?: boolean }>()
  for (const entry of entries) {
    if (!entry.old) continue
    const migration = migrations.get(entry.old) ?? { old: entry.old, db: [] }
    if (entry.new) migration.new = entry.new
    if (entry.step === "db" && entry.phase === "intent") migration.db.push(entry)
    if (entry.step === "end-old" && entry.phase === "intent") migration.ended = entry.mode as string
    if (entry.step === "rollback-copy" && entry.phase === "done") migration.rolledBack = true
    migrations.set(entry.old, migration)
  }
  return [...migrations.values()].filter((migration) => migration.new && !migration.rolledBack && (!only.size || only.has(migration.old)))
}

async function runVerify() {
  await checkKeys()
  const migrations = readLog(logPath!)
  let bad = 0
  for (const migration of migrations) {
    const [old, copy] = await Promise.all([stripe.subscriptions.retrieve(migration.old), stripe.subscriptions.retrieve(migration.new!)])
    const issues: string[] = []
    if (copy.status !== "active") issues.push(`copy is ${copy.status}`)
    if (copy.application_fee_percent !== FEE_PERCENT) issues.push(`copy fee is ${copy.application_fee_percent}`)
    if (!copy.application) issues.push("copy was not created by an application")
    if (!ENDED.has(old.status) && !old.cancel_at_period_end) issues.push(`old is still ${old.status} and not set to cancel`)
    const stale = await currentLinks(old.id)
    if (stale) issues.push(`old is still saved on ${stale}`)
    if (!(await currentLinks(copy.id))) issues.push("no enrollment points at the copy (fine if it was never linked)")
    if (issues.length) bad++
    console.log(`${issues.length ? "⚠" : "✔"} ${old.id} → ${copy.id} (renews ${date(periodEnd(copy))})${issues.length ? `: ${issues.join("; ")}` : ""}`)
  }
  console.log(`\n${migrations.length - bad} of ${migrations.length} look right.`)
}

async function runUndo() {
  await checkKeys()
  const migrations = readLog(logPath!)
  const plans: { migration: (typeof migrations)[number]; old: Stripe.Subscription; copy: Stripe.Subscription; action: string }[] = []
  for (const migration of migrations) {
    const [old, copy] = await Promise.all([stripe.subscriptions.retrieve(migration.old), stripe.subscriptions.retrieve(migration.new!)])
    const action = ENDED.has(copy.status)
      ? "copy is already canceled; nothing to undo"
      : ENDED.has(old.status)
        ? "KEEP: the old subscription was canceled and Stripe cannot restore it, so the copy stays (the family keeps paying through it)"
        : "restore: un-schedule the old cancellation, point the database back at the old subscription, cancel the copy (no proration, no invoice)"
    plans.push({ migration, old, copy, action })
    console.log(`${migration.old} ← ${migration.new}: ${action}`)
  }
  const restorable = plans.filter((plan) => plan.action.startsWith("restore"))
  if (!live) return console.log(`\nDry run: would restore ${restorable.length}. Add --live to undo.`)
  if (!restorable.length) return console.log("\nNothing can be restored.")
  await confirm(`This will restore ${restorable.length} old subscription(s) and cancel their copies.`, `UNDO ${restorable.length}`)
  console.log(`Logging to ${runLog}`)

  for (const { migration, old, copy } of restorable) {
    // Order matters: the database must stop pointing at the copy before it
    // is canceled, or the webhook would mark the enrollment canceled.
    if (old.cancel_at_period_end || old.metadata?.[MIGRATED_TO]) {
      log({ step: "undo-old", phase: "intent", old: old.id, new: copy.id })
      await stripe.subscriptions.update(old.id, { cancel_at_period_end: false, metadata: { [MIGRATED_TO]: "" } })
      log({ step: "undo-old", phase: "done", old: old.id, new: copy.id })
    }
    for (const entry of migration.db) {
      const before = entry.before as Record<string, unknown>
      if (entry.table === "Enrollments") {
        log({ step: "undo-db", phase: "intent", old: old.id, new: copy.id, table: "Enrollments", enrollment_id: before.enrollment_id })
        const { error } = await db.from("Enrollments").update({
          stripe_subscription_id: old.id,
          subscription_status: before.subscription_status,
          current_period_start: before.current_period_start,
          current_period_end: before.current_period_end,
        }).eq("enrollment_id", before.enrollment_id as string).eq("stripe_subscription_id", copy.id)
        if (error) fail(`Restoring Enrollments ${before.enrollment_id}: ${error.message}`)
      } else {
        const column = entry.column as string
        log({ step: "undo-db", phase: "intent", old: old.id, new: copy.id, table: "CheerEnrollments", column, enrollment_id: before.enrollment_id })
        const { error } = await db.from("CheerEnrollments").update({ [column]: old.id })
          .eq("enrollment_id", before.enrollment_id as string).eq(column, copy.id)
        if (error) fail(`Restoring CheerEnrollments ${before.enrollment_id}: ${error.message}`)
      }
      log({ step: "undo-db", phase: "done", old: old.id, new: copy.id, enrollment_id: before.enrollment_id })
    }
    const stale = await currentLinks(copy.id)
    if (stale) fail(`${copy.id} is still saved on ${stale}; not canceling it. Fix the database and re-run undo.`)
    log({ step: "undo-copy", phase: "intent", old: old.id, new: copy.id })
    await stripe.subscriptions.cancel(copy.id, { prorate: false, invoice_now: false })
    log({ step: "undo-copy", phase: "done", old: old.id, new: copy.id })
    console.log(`✔ restored ${old.id}, canceled ${copy.id}`)
  }
}

if (command === "verify") await runVerify()
else if (command === "undo") await runUndo()
else await runPlanOrMigrate()
