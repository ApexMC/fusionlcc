import "server-only"

import type Stripe from "stripe"

import { getClassCheckoutPricing, isMissingResource } from "@/lib/account/class-checkout"
import { findMultiAthleteCouponId, type MultiAthleteDiscountTier } from "@/lib/account/payments"
import { getStripe } from "@/lib/stripe/server"
import { createAdminClient } from "@/lib/supabase/admin"

type MovedDiscount = { coupon: string } | { discount: string }

type MovedDiscounts = {
  /** Undefined when the current discounts carry over as they are; "" clears them. */
  discounts?: MovedDiscount[] | ""
  metadata: Record<string, string>
}

const manualMessage =
  "Move this subscription in Stripe manually, then update the enrollment. Nothing was changed."

async function getDiscountTier(sourceCouponId: string): Promise<MultiAthleteDiscountTier | null> {
  const { data, error } = await createAdminClient()
    .from("Coupons")
    .select("athlete_count")
    .eq("stripe_coupon_id", sourceCouponId)
    .limit(1)

  if (error) {
    throw new Error(`Unable to check the multi-athlete discount: ${error.message}`)
  }

  const tier = String(data?.[0]?.athlete_count ?? "")
  return tier === "2" || tier === "3+" ? tier : null
}

async function retrieveCoupon(couponId: string) {
  try {
    return await getStripe().coupons.retrieve(couponId, { expand: ["applies_to"] })
  } catch (error) {
    if (!isMissingResource(error)) throw error
    throw new Error(`This subscription's discount no longer exists as a coupon in Stripe. ${manualMessage}`)
  }
}

/** The new class's discount at this tier, checked against its price and product. */
async function getClassDiscount(tier: MultiAthleteDiscountTier, priceId: string, classId: string | number) {
  try {
    return await getClassCheckoutPricing({
      priceId,
      couponId: await findMultiAthleteCouponId(tier, classId),
    })
  } catch (error) {
    // These messages are also shown to families at checkout.
    const reason = error instanceof Error ? error.message.replace(/ Please contact us\.$/, "") : "Unknown error."
    throw new Error(`The multi-athlete discount could not be moved to the new class: ${reason} Nothing was changed.`)
  }
}

/**
 * The discounts a class subscription needs after it moves to another class.
 *
 * A multi-athlete discount is limited to the product of the class it was
 * bought for, and Stripe silently stops applying it when the price changes to
 * another product. This swaps it for the new class's discount at the same
 * tier. Discounts staff added themselves are kept when they still apply.
 *
 * Throws, before anything is changed, when a discount could be lost.
 */
export async function getMovedClassDiscounts({
  discounts,
  priceId,
  classId,
}: {
  /** Must be expanded. */
  discounts: Array<string | Stripe.Discount> | null | undefined
  priceId: string
  classId: string | number
}): Promise<MovedDiscounts> {
  if (!discounts?.length) return { metadata: {} }

  const price = await getStripe().prices.retrieve(priceId)
  const productId = typeof price.product === "string" ? price.product : price.product.id
  const moved: MovedDiscount[] = []
  const metadata: Record<string, string> = {}
  let changed = false

  for (const discount of discounts) {
    const source = typeof discount === "string" ? null : discount.source?.coupon
    const couponId = typeof source === "string" ? source : source?.id

    if (typeof discount === "string" || !couponId) {
      throw new Error(`This subscription has a discount that could not be read. ${manualMessage}`)
    }

    const coupon = await retrieveCoupon(couponId)
    const tier = await getDiscountTier(coupon.metadata?.source_coupon_id ?? coupon.id)

    if (!tier) {
      if (coupon.applies_to && !coupon.applies_to.products.includes(productId)) {
        throw new Error(`The discount "${coupon.name ?? coupon.id}" does not apply to the new class. ${manualMessage}`)
      }
      moved.push({ discount: discount.id })
      continue
    }

    const pricing = await getClassDiscount(tier, priceId, classId)
    const nextCouponId = pricing.discounts?.[0]?.coupon
    const nextCoupon = !nextCouponId || nextCouponId === coupon.id ? coupon : await retrieveCoupon(nextCouponId)

    if (nextCouponId && nextCoupon.applies_to && !nextCoupon.applies_to.products.includes(productId)) {
      throw new Error(`The multi-athlete discount does not apply to the new class. ${manualMessage}`)
    }

    if (nextCouponId === coupon.id) {
      moved.push({ discount: discount.id })
      continue
    }

    // A new discount would restart the months a time-limited one has left.
    if (coupon.duration !== "forever") {
      throw new Error(`This subscription's multi-athlete discount is time-limited. ${manualMessage}`)
    }

    changed = true
    // Empty values clear details about the old class's discount.
    Object.assign(
      metadata,
      { class_price_id: "", multi_athlete_coupon_id: "", multi_athlete_checkout_coupon_id: "" },
      pricing.metadata
    )
    // A free class has nothing to discount.
    if (nextCouponId) moved.push({ coupon: nextCouponId })
  }

  return changed ? { discounts: moved.length ? moved : "", metadata } : { metadata }
}
