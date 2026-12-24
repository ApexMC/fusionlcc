import { revalidateTag } from "next/cache"
import { NextResponse } from "next/server"
import Stripe from "stripe"

import { createAdminClient } from "@/lib/supabase/admin"
import {
  normalizeEnrollmentPaymentStatus,
  updateEnrollmentFromSubscription,
} from "@/lib/account/payments"
import {
  findCheerEnrollmentIdBySubscription,
  splitAndFinalizeCheerCheckout,
  updateCheerEnrollmentFromSubscription,
} from "@/lib/account/cheer-payments"
import { isEndedSubscription } from "@/lib/account/customer-billing-types"
import { failedPaymentsCacheTag, stripeRevenueCacheTag } from "@/lib/account/revenue"
import { getStripe } from "@/lib/stripe/server"

export const runtime = "nodejs"

function getStripeId(value: string | { id: string } | null | undefined) {
  if (!value) {
    return null
  }

  return typeof value === "string" ? value : value.id
}

function getInvoiceSubscriptionId(invoice: Stripe.Invoice) {
  const subscription = invoice.parent?.type === "subscription_details"
    ? invoice.parent.subscription_details?.subscription
    : null
  // Older webhook snapshots keep the subscription at the top level.
  const invoiceWithSubscription = invoice as Stripe.Invoice & {
    subscription?: string | Stripe.Subscription | null
  }

  return getStripeId(subscription ?? invoiceWithSubscription.subscription)
}

async function findEnrollmentIdBySubscription(subscriptionId: string) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("Enrollments")
    .select("enrollment_id")
    .eq("stripe_subscription_id", subscriptionId)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }

  return data?.enrollment_id ? String(data.enrollment_id) : null
}

/**
 * Staff can create a subscription in the Stripe Dashboard, so it names no
 * enrollment and the family cannot see it until an admin links the two.
 */
function logUnlinkedSubscription(
  subscription: Stripe.Subscription,
  eventType: Stripe.Event.Type
) {
  const details = {
    eventType,
    subscriptionId: subscription.id,
    customerId: getStripeId(subscription.customer),
    status: subscription.status,
  }

  if (isEndedSubscription(subscription.status)) {
    console.log("[stripe webhook] An ended subscription matches no enrollment. Nothing to link.", details)
    return
  }

  console.warn("[stripe webhook] A running subscription matches no enrollment, so the family cannot see it. Link or cancel it on the admin Billing page.", details)
}

async function updatePaymentStatusBySubscription({
  subscriptionId,
  paymentStatus,
}: {
  subscriptionId: string
  paymentStatus: string
}) {
  const supabase = createAdminClient()
  const { error } = await supabase
    .from("Enrollments")
    .update({
      payment_status: normalizeEnrollmentPaymentStatus(paymentStatus),
    })
    .eq("stripe_subscription_id", subscriptionId)

  if (error) {
    throw new Error(error.message)
  }
}

async function updateParentBalance(customer: Stripe.Customer) {
  const supabase = createAdminClient()
  const { error } = await supabase
    .from("Parents")
    .update({ balance: (customer.balance * -1) / 100 })
    .eq("stripe_customer_id", customer.id)

  if (error) {
    throw new Error(error.message)
  }
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  if (session.metadata?.enrollment_kind === "cheer") {
    const enrollmentId =
      session.metadata.cheer_enrollment_id ?? session.client_reference_id
    const tuitionPriceId = session.metadata.tuition_price_id
    const feePriceId = session.metadata.fee_price_id

    if (!enrollmentId || !tuitionPriceId || !feePriceId) {
      throw new Error(
        "Completed cheer Checkout session is missing billing metadata."
      )
    }

    await splitAndFinalizeCheerCheckout({
      session,
      enrollmentId,
      tuitionPriceId,
      feePriceId,
    })
    return
  }

  const enrollmentId =
    session.metadata?.enrollment_id ?? session.client_reference_id
  const subscriptionId = getStripeId(session.subscription)

  console.log("[handleCheckoutCompleted]", {
    enrollmentId,
    subscriptionId,
    metadata: session.metadata,
    clientReferenceId: session.client_reference_id,
  })

  if (!enrollmentId || !subscriptionId) {
    return
  }

  const stripe = getStripe()
  const subscription = await stripe.subscriptions.retrieve(subscriptionId)

  await updateEnrollmentFromSubscription({
    enrollmentId,
    customerId: getStripeId(session.customer),
    subscription,
    paymentStatus: session.payment_status ?? null,
    eventType: "checkout.session.completed",
  })
}

async function handleSubscriptionEvent(
  eventSubscription: Stripe.Subscription,
  type: Stripe.Event.Type
) {
  // Stripe does not deliver events in order, so the event's snapshot can be
  // older than the subscription's current state. Read the latest version so a
  // late event cannot roll an enrollment back (for example, canceled to active).
  // Canceled subscriptions can still be retrieved.
  const subscription = await getStripe().subscriptions.retrieve(
    eventSubscription.id
  )
  const cheerEnrollmentId =
    subscription.metadata?.cheer_enrollment_id ??
    (await findCheerEnrollmentIdBySubscription(subscription.id))

  if (cheerEnrollmentId) {
    await updateCheerEnrollmentFromSubscription({
      enrollmentId: cheerEnrollmentId,
      customerId: getStripeId(subscription.customer),
      subscription,
    })
    return
  }

  const enrollmentId =
    subscription.metadata?.enrollment_id ??
    (await findEnrollmentIdBySubscription(subscription.id))

  if (!enrollmentId) {
    logUnlinkedSubscription(subscription, type)
    return
  }

  await updateEnrollmentFromSubscription({
    enrollmentId,
    customerId: getStripeId(subscription.customer),
    subscription,
    eventType: type,
  })
}

/** Null when the invoice says nothing about payment, such as a voided one. */
function getInvoicePaymentStatus(invoice: Stripe.Invoice) {
  if (invoice.status === "paid") {
    return "paid"
  }

  return invoice.status === "open" || invoice.status === "uncollectible"
    ? "payment_failed"
    : null
}

async function handleInvoiceEvent(
  eventInvoice: Stripe.Invoice,
  eventType: Stripe.Event.Type
) {
  if (!getInvoiceSubscriptionId(eventInvoice)) {
    return
  }

  // Events can arrive late or be retried, so a failed attempt may since have
  // been paid. Read the invoice's current state instead of trusting the event.
  const stripe = getStripe()
  const invoice = await stripe.invoices.retrieve(eventInvoice.id)
  const paymentStatus = getInvoicePaymentStatus(invoice)
  const subscriptionId =
    getInvoiceSubscriptionId(invoice) ?? getInvoiceSubscriptionId(eventInvoice)

  if (!subscriptionId) {
    return
  }

  const subscription = await stripe.subscriptions.retrieve(subscriptionId)
  const cheerEnrollmentId =
    subscription.metadata?.cheer_enrollment_id ??
    (await findCheerEnrollmentIdBySubscription(subscription.id))

  if (cheerEnrollmentId) {
    await updateCheerEnrollmentFromSubscription({
      enrollmentId: cheerEnrollmentId,
      customerId: getStripeId(invoice.customer),
      subscription,
      paymentStatus,
    })
    return
  }

  const enrollmentId =
    subscription.metadata?.enrollment_id ??
    (await findEnrollmentIdBySubscription(subscription.id))

  if (enrollmentId) {
    await updateEnrollmentFromSubscription({
      enrollmentId,
      customerId: getStripeId(invoice.customer),
      subscription,
      paymentStatus,
      eventType,
    })
    return
  }

  logUnlinkedSubscription(subscription, eventType)

  if (paymentStatus) {
    await updatePaymentStatusBySubscription({
      subscriptionId,
      paymentStatus,
    })
  }
}

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature")
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET

  if (!signature || !webhookSecret) {
    return NextResponse.json(
      { error: "Stripe webhook signing is not configured." },
      { status: 400 }
    )
  }

  const stripe = getStripe()
  const body = await request.text()
  let event: Stripe.Event

  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Invalid webhook signature."
    return NextResponse.json({ error: message }, { status: 400 })
  }

  // Connect endpoints can receive events for every account on the platform.
  if (event.account !== process.env.STRIPE_CONNECTED_ACCOUNT_ID?.trim()) {
    return NextResponse.json({ received: true, ignored: true })
  }

  try {
    switch (event.type) {
      case "customer.updated":
        await updateParentBalance(event.data.object as Stripe.Customer)
        break
      case "checkout.session.completed":
        await handleCheckoutCompleted(
          event.data.object as Stripe.Checkout.Session
        )
        break
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await handleSubscriptionEvent(
          event.data.object as Stripe.Subscription,
          event.type
        )
        break
      // Credit or a payment recorded by hand settles an invoice with only
      // "invoice.paid". A card payment sends both, which is safe to repeat.
      case "invoice.paid":
      case "invoice.payment_succeeded":
      case "invoice.payment_failed":
        await handleInvoiceEvent(
          event.data.object as Stripe.Invoice,
          event.type
        )
        break
      default:
        break
    }

    // Keep the admin's failed-payment count and revenue figures current.
    // Failed payments must drop off right away once a family pays.
    if (event.type.startsWith("invoice.")) {
      revalidateTag(failedPaymentsCacheTag, { expire: 0 })
      revalidateTag(stripeRevenueCacheTag, "max")
    } else if (event.type.startsWith("customer.subscription.")) {
      revalidateTag(stripeRevenueCacheTag, "max")
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to process webhook."
    return NextResponse.json({ error: message }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}
