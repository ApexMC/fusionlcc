"use server"

import { logActivity } from "@/lib/account/activity-log"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { formatBillingMoney } from "@/lib/account/customer-billing-types"
import { getFamilyCustomerIds, getOpenInvoices } from "@/lib/account/family-stripe"
import { sendContactEmail } from "@/lib/contact/email"
import { getAccountUrl } from "@/lib/site_url"
import { createAdminClient } from "@/lib/supabase/admin"

type ActionResult = { ok: boolean; message: string }

type ReminderParent = {
  parent_id: string | number
  user_id: string | null
  first_name: string | null
  last_name: string | null
  email: string | null
  stripe_customer_id: string | null
}

function formatDueDate(seconds: number | null) {
  if (!seconds) return null
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" })
    .format(new Date(seconds * 1000))
}

/**
 * Emails a family the links to pay their open Stripe invoices. Stripe's
 * hosted invoice page lets them pay with a new card without signing in.
 */
export async function sendPaymentReminder(parentId: string): Promise<ActionResult> {
  let actor
  try {
    actor = requireAdminSession(await getAccountSession())
  } catch {
    return { ok: false, message: "Only admins can send payment reminders." }
  }

  if (!/^[\w-]{1,64}$/.test(parentId)) {
    return { ok: false, message: "Choose a family first." }
  }

  const { data: parent, error } = await createAdminClient()
    .from("Parents")
    .select("parent_id,user_id,first_name,last_name,email,stripe_customer_id")
    .eq("parent_id", parentId)
    .maybeSingle<ReminderParent>()

  if (error) return { ok: false, message: error.message }
  if (!parent) return { ok: false, message: "That family could not be found." }
  if (!parent.email) return { ok: false, message: "This family has no email address on file." }
  let invoices
  try {
    // Every Stripe customer that bills this family, not just the parent's own.
    const customerIds = await getFamilyCustomerIds(parent)
    if (!customerIds.length) return { ok: false, message: "This family has no Stripe billing account." }
    invoices = await getOpenInvoices(customerIds)
  } catch (stripeError) {
    console.error("Open invoices could not be loaded for a reminder", stripeError)
    return { ok: false, message: "Stripe invoices could not be loaded. Try again." }
  }

  const payable = invoices.filter((invoice) => invoice.hostedInvoiceUrl)
  if (!payable.length) {
    return { ok: false, message: "This family has no open invoices to pay." }
  }

  const totalsByCurrency = new Map<string, number>()
  for (const invoice of payable) {
    totalsByCurrency.set(invoice.currency, (totalsByCurrency.get(invoice.currency) ?? 0) + invoice.amountRemaining)
  }
  const totalLabel = [...totalsByCurrency]
    .map(([currency, amount]) => formatBillingMoney(amount, currency))
    .join(" + ")
  const greeting = parent.first_name ? `Hi ${parent.first_name},` : "Hello,"
  const lines = payable.map((invoice) => {
    const due = formatDueDate(invoice.dueDate)
    return [
      `- ${invoice.description ?? `Invoice ${invoice.number ?? ""}`.trim()}: ${formatBillingMoney(invoice.amountRemaining, invoice.currency)}${due ? ` (due ${due})` : ""}`,
      `  Pay securely: ${invoice.hostedInvoiceUrl}`,
    ].join("\n")
  })

  try {
    await sendContactEmail({
      to: parent.email,
      subject: "Payment reminder from Fusion LCC",
      message: [
        greeting,
        "",
        payable.length === 1
          ? "We weren't able to collect a recent payment. You can pay the open invoice below:"
          : `We weren't able to collect ${payable.length} recent payments. You can pay the open invoices below:`,
        "",
        ...lines,
        "",
        `Total due: ${totalLabel}`,
        "",
        `To update the card we charge each month, sign in at ${getAccountUrl()} and open Subscriptions & Payments.`,
        "",
        "If you've already paid, thank you, and please ignore this email. Reply with any questions.",
        "",
        "Fusion LCC",
      ].join("\n"),
    })
  } catch (emailError) {
    console.error("Payment reminder email failed", emailError)
    return { ok: false, message: "The reminder email could not be sent. Check the email settings." }
  }

  await logActivity({
    actorUserId: actor.userId,
    action: "payment_reminder.sent",
    entityType: "parent",
    entityId: String(parent.parent_id),
    summary: `Sent a payment reminder to ${[parent.first_name, parent.last_name].filter(Boolean).join(" ") || parent.email} for ${totalLabel}`,
    details: { invoiceIds: payable.map((invoice) => invoice.invoiceId) },
  })

  return { ok: true, message: `Reminder sent to ${parent.email}.` }
}
