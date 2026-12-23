import "server-only"

import type Stripe from "stripe"

export type CardOnFile = {
  paymentMethodId: string
  brand: string | null
  last4: string | null
  expMonth: number
  expYear: number
  /** "default" is the customer's invoice default; "subscription" is set only on a subscription. */
  source: "default" | "subscription"
  expired: boolean
  expiresSoon: boolean
}

/** A saved way to pay that is not a card, such as Link or a bank account. */
export type OtherMethodOnFile = {
  paymentMethodId: string
  label: string
  /** The Link email or the end of the account number, when Stripe has one. */
  detail: string | null
  source: CardOnFile["source"]
}

// Subscriptions whose next renewal will charge their card.
const billingSubscriptionStatuses = new Set(["active", "trialing", "past_due", "unpaid"])

function cardFromMethod(
  method: string | Stripe.PaymentMethod | null | undefined,
  source: CardOnFile["source"],
  now: Date
): CardOnFile | null {
  if (!method || typeof method === "string" || !method.card) return null
  const { brand, last4, exp_month: expMonth, exp_year: expYear } = method.card
  // A card works through the last day of its expiry month.
  const msLeft = Date.UTC(expYear, expMonth, 1) - now.getTime()

  return {
    paymentMethodId: method.id,
    brand,
    last4,
    expMonth,
    expYear,
    source,
    expired: msLeft <= 0,
    expiresSoon: msLeft > 0 && msLeft <= 30 * 24 * 60 * 60 * 1000,
  }
}

/**
 * The cards Stripe will charge for a customer: the customer's invoice default
 * plus any card set only on a billing subscription. Checkout in subscription
 * mode saves the card on the subscription, not as the customer default, so
 * both places must be read. Requires `invoice_settings.default_payment_method`
 * on the customer and `default_payment_method` on subscriptions to be expanded.
 */
export function getCardsOnFile(
  customer: Stripe.Customer | Stripe.DeletedCustomer,
  subscriptions: Stripe.Subscription[],
  now = new Date()
): CardOnFile[] {
  const cards = new Map<string, CardOnFile>()
  if (!customer.deleted) {
    const card = cardFromMethod(customer.invoice_settings?.default_payment_method, "default", now)
    if (card) cards.set(card.paymentMethodId, card)
  }

  for (const subscription of subscriptions) {
    if (!billingSubscriptionStatuses.has(subscription.status)) continue
    const card = cardFromMethod(subscription.default_payment_method, "subscription", now)
    if (card && !cards.has(card.paymentMethodId)) cards.set(card.paymentMethodId, card)
  }

  return [...cards.values()]
}

/** Like getCardsOnFile, for the methods it leaves out because they are not cards. */
export function getOtherMethodsOnFile(
  customer: Stripe.Customer | Stripe.DeletedCustomer,
  subscriptions: Stripe.Subscription[]
): OtherMethodOnFile[] {
  const methods = new Map<string, OtherMethodOnFile>()
  const add = (method: string | Stripe.PaymentMethod | null | undefined, source: CardOnFile["source"]) => {
    if (!method || typeof method === "string" || method.card || methods.has(method.id)) return
    const last4 = method.us_bank_account?.last4 ?? method.sepa_debit?.last4
    methods.set(method.id, {
      paymentMethodId: method.id,
      label: method.us_bank_account?.bank_name ?? method.type.replaceAll("_", " ").replace(/^\w/, (letter) => letter.toUpperCase()),
      detail: last4 ? `•••• ${last4}` : method.link?.email ?? null,
      source,
    })
  }

  if (!customer.deleted) add(customer.invoice_settings?.default_payment_method, "default")
  for (const subscription of subscriptions) {
    if (billingSubscriptionStatuses.has(subscription.status)) add(subscription.default_payment_method, "subscription")
  }

  return [...methods.values()]
}
