import { NextResponse } from "next/server"

import { familyPermissionMessages, getAccountSession, hasFamilyPermission } from "@/lib/account/auth"

import {
  ensureApprovedEnrollment,
  ensureClassPaymentRequired,
  getClassBillingConfig,
  getMultiAthleteCouponId,
  getParentEnrollmentPaymentContext,
  prepareClassCheckout,
  saveStripeCustomerId,
} from "@/lib/account/payments"
import { getStripe, getNextBillingAnchorUnix } from "@/lib/stripe/server"
import { getCheckoutConfirmationPath } from "@/lib/account/checkout-confirmation"
import { getClassCheckoutPricing } from "@/lib/account/class-checkout"
import { getRequestSiteOrigin, isCrossSiteRequest } from "@/lib/site_url"

export async function POST(
  request: Request,
  { params }: { params: Promise<{ enrollmentId: string }> }
) {
  if (isCrossSiteRequest(request)) {
    return NextResponse.json(
      { error: "Checkout must be started from this site." },
      { status: 403 }
    )
  }

  if (!hasFamilyPermission(await getAccountSession(), "pay")) {
    return NextResponse.json(
      { error: familyPermissionMessages.pay },
      { status: 403 }
    )
  }

  try {
    const { enrollmentId } = await params
    const context = await getParentEnrollmentPaymentContext(enrollmentId)
    ensureApprovedEnrollment(context.enrollment)
    await ensureClassPaymentRequired(context.athlete.athlete_id)

    const { stripePriceId, billingDay, programType } = getClassBillingConfig(
      context.classRecord
    )
    const stripeCouponId = await getMultiAthleteCouponId({
      parentId: context.parent.parent_id,
      classId: context.enrollment.class_id ?? context.classRecord.class_id,
    })
    const stripe = getStripe()
    let stripeCustomerId =
      context.parent.stripe_customer_id ??
      context.enrollment.stripe_customer_id ??
      null

    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({
        email: context.parent.email ?? undefined,
        name: [context.parent.first_name, context.parent.last_name]
          .filter(Boolean)
          .join(" "),
        metadata: {
          user_id: context.userId,
          parent_id: String(context.parent.parent_id),
        },
      })
      stripeCustomerId = customer.id
    }

    await saveStripeCustomerId({
      enrollmentId: context.enrollment.enrollment_id,
      parentId: context.parent.parent_id,
      stripeCustomerId,
    })
    await prepareClassCheckout({
      enrollment: context.enrollment,
      customerId: stripeCustomerId,
    })

    const origin = getRequestSiteOrigin(request)
    const billingAnchor = getNextBillingAnchorUnix(billingDay)
    const pricing = await getClassCheckoutPricing({
      priceId: stripePriceId,
      couponId: stripeCouponId,
    })
    const metadata = {
      ...pricing.metadata,
      user_id: context.userId,
      parent_id: String(context.parent.parent_id),
      athlete_id: String(context.athlete.athlete_id),
      schedule_id: context.scheduleId,
      class_id: String(context.classRecord.class_id),
      enrollment_id: String(context.enrollment.enrollment_id),
      program_type: programType,
    }
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: stripeCustomerId,
      payment_method_collection: "always",
      line_items: pricing.lineItems,
      discounts: pricing.discounts,
      success_url: `${origin}${getCheckoutConfirmationPath({
        kind: "class",
        enrollmentId: String(context.enrollment.enrollment_id),
        sessionId: "{CHECKOUT_SESSION_ID}",
      })}`,
      cancel_url: `${origin}/account/family?checkout=canceled&enrollment=${context.enrollment.enrollment_id}`,
      client_reference_id: String(context.enrollment.enrollment_id),
      metadata,
      subscription_data: {
        application_fee_percent: 1.5,
        billing_cycle_anchor: billingAnchor,
        metadata,
        proration_behavior: "create_prorations",
      },
    })

    return NextResponse.json({ url: session.url })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to start checkout."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
