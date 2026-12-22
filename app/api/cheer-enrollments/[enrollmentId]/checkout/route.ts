import { NextResponse } from "next/server"

import { familyPermissionMessages, getAccountSession, hasFamilyPermission } from "@/lib/account/auth"

import {
  ensureApprovedCheerEnrollment,
  ensureSignedCheerContract,
  getCheerBillingConfig,
  getCheerCheckoutFeeProration,
  getParentCheerEnrollmentPaymentContext,
  prepareCheerCheckout,
  recoverCompletedCheerCheckout,
  saveCheerStripeCustomerId,
} from "@/lib/account/cheer-payments"
import { getNextBillingAnchorUnix, getStripe } from "@/lib/stripe/server"
import { getCheckoutConfirmationPath } from "@/lib/account/checkout-confirmation"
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
    const context = await getParentCheerEnrollmentPaymentContext(enrollmentId)
    ensureApprovedCheerEnrollment(context.enrollment)
    ensureSignedCheerContract(context.enrollment)

    const { tuitionPriceId, feePriceId } = getCheerBillingConfig(context.team)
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

    await saveCheerStripeCustomerId({
      enrollmentId: context.enrollment.enrollment_id,
      parentId: context.parent.parent_id,
      stripeCustomerId,
    })

    const origin = getRequestSiteOrigin(request)
    const recoveredCheckout = await recoverCompletedCheerCheckout({
      enrollmentId: String(context.enrollment.enrollment_id),
      customerId: stripeCustomerId,
    })

    if (recoveredCheckout) {
      return NextResponse.json({
        url: `${origin}${getCheckoutConfirmationPath({
          kind: "cheer",
          enrollmentId: String(context.enrollment.enrollment_id),
          sessionId: recoveredCheckout,
        })}`,
      })
    }

    await prepareCheerCheckout({
      enrollmentId: context.enrollment.enrollment_id,
      customerId: stripeCustomerId,
    })

    const now = new Date()
    const tuitionBillingAnchor = getNextBillingAnchorUnix(1, now)
    const feeProration = await getCheerCheckoutFeeProration({
      customerId: stripeCustomerId,
      feePriceId,
      billingAnchor: getNextBillingAnchorUnix(15, now),
    })
    const metadata = {
      user_id: context.userId,
      parent_id: String(context.parent.parent_id),
      athlete_id: String(context.athlete.athlete_id),
      team_id: String(context.team.team_id),
      cheer_enrollment_id: String(context.enrollment.enrollment_id),
      enrollment_kind: "cheer",
      subscription_role: "tuition",
      tuition_price_id: tuitionPriceId,
      fee_price_id: feePriceId,
      fee_proration_end: String(feeProration.periodEnd),
      program_type: "competitive_cheer",
    }
    const session = await stripe.checkout.sessions.create(
      {
        mode: "subscription",
        customer: stripeCustomerId,
        payment_method_collection: "always",
        line_items: [
          { price: tuitionPriceId, quantity: 1 },
          feeProration.lineItem,
        ],
        success_url: `${origin}${getCheckoutConfirmationPath({
          kind: "cheer",
          enrollmentId: String(context.enrollment.enrollment_id),
          sessionId: "{CHECKOUT_SESSION_ID}",
        })}`,
        cancel_url: `${origin}/account/family?checkout=canceled&cheerEnrollment=${context.enrollment.enrollment_id}`,
        client_reference_id: String(context.enrollment.enrollment_id),
        metadata,
        custom_text: {
          submit: {
            message:
              "Today's charge is prorated: tuition covers the time until the next 1st, and cheer fees cover the time until the next 15th. Full monthly amounts renew on those dates.",
          },
        },
        subscription_data: {
          application_fee_percent: 1.5,
          billing_cycle_anchor: tuitionBillingAnchor,
          metadata,
          proration_behavior: "create_prorations",
        },
      },
      {
        idempotencyKey: `cheer-checkout-prorated:${context.enrollment.enrollment_id}:${tuitionPriceId}:${feePriceId}:${tuitionBillingAnchor}:${feeProration.periodStart}:${feeProration.periodEnd}`,
      }
    )

    return NextResponse.json({ url: session.url })
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unable to start cheer checkout."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
