"use server"

import { revalidatePath } from "next/cache"

import { logActivity } from "@/lib/account/activity-log"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { formatBillingMoney } from "@/lib/account/customer-billing-types"
import { getFamilyCustomerIds } from "@/lib/account/family-stripe"
import { isMissingTableError } from "@/lib/account/schema-errors"
import { getStripe } from "@/lib/stripe/server"
import { createAdminClient } from "@/lib/supabase/admin"

type ActionResult = { ok: boolean; message: string }

const parentIdPattern = /^[\w-]{1,64}$/
const maxCreditCents = 500_000

async function requireAdmin() {
  try {
    return requireAdminSession(await getAccountSession())
  } catch {
    return null
  }
}

async function getParent(parentId: string) {
  const { data, error } = await createAdminClient()
    .from("Parents")
    .select("parent_id,user_id,first_name,last_name,email,stripe_customer_id")
    .eq("parent_id", parentId)
    .maybeSingle<{
      parent_id: string | number
      user_id: string | null
      first_name: string | null
      last_name: string | null
      email: string | null
      stripe_customer_id: string | null
    }>()

  if (error) throw new Error(error.message)
  return data
}

function familyLabel(parent: { first_name: string | null; last_name: string | null; email: string | null }) {
  return [parent.first_name, parent.last_name].filter(Boolean).join(" ") || parent.email || "family"
}

export async function addFamilyNote(parentId: string, body: string): Promise<ActionResult> {
  const actor = await requireAdmin()
  if (!actor) return { ok: false, message: "Only admins can add family notes." }

  const text = typeof body === "string" ? body.trim() : ""
  if (!parentIdPattern.test(parentId) || !text || text.length > 4000) {
    return { ok: false, message: "Write a note under 4,000 characters." }
  }

  const parent = await getParent(parentId)
  if (!parent) return { ok: false, message: "That family could not be found." }

  const { error } = await createAdminClient().from("FamilyNotes").insert({
    parent_id: parentId,
    body: text,
    created_by: actor.userId,
  })

  if (error) {
    return {
      ok: false,
      message: isMissingTableError(error)
        ? "Apply the dashboard migration before adding family notes."
        : error.message,
    }
  }

  await logActivity({
    actorUserId: actor.userId,
    action: "family_note.created",
    entityType: "parent",
    entityId: parentId,
    summary: `Added a note to ${familyLabel(parent)}`,
  })

  revalidatePath(`/account/admin/customers/${parentId}`)
  return { ok: true, message: "Note added." }
}

/**
 * Adds account credit in Stripe. Credit is applied automatically to the
 * family's next invoices before their card is charged.
 */
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function addFamilyCredit({
  parentId,
  customerId,
  amount,
  reason,
  requestId,
}: {
  parentId: string
  /** Which of the family's Stripe customers receives the credit. */
  customerId?: string
  amount: string
  reason: string
  /** Created once per submission in the browser; makes retries safe. */
  requestId: string
}): Promise<ActionResult> {
  const actor = await requireAdmin()
  if (!actor) return { ok: false, message: "Only admins can add account credit." }

  const cents = Math.round(Number.parseFloat(String(amount).replace(/[$,\s]/g, "")) * 100)
  const description = typeof reason === "string" ? reason.trim() : ""

  if (!parentIdPattern.test(parentId)) return { ok: false, message: "Choose a family first." }
  if (typeof requestId !== "string" || !requestIdPattern.test(requestId)) {
    return { ok: false, message: "Reopen the credit form and try again." }
  }
  if (!Number.isFinite(cents) || cents < 1 || cents > maxCreditCents) {
    return { ok: false, message: "Enter a credit between $0.01 and $5,000." }
  }
  if (!description || description.length > 200) {
    return { ok: false, message: "Add a short reason (under 200 characters). The family sees it on their credit history." }
  }

  const parent = await getParent(parentId)
  if (!parent) return { ok: false, message: "That family could not be found." }
  // Only the family's own customers can receive credit, never a browser-supplied ID.
  const familyCustomerIds = await getFamilyCustomerIds(parent)
  const targetCustomerId = customerId ? familyCustomerIds.find((id) => id === customerId) : familyCustomerIds[0]
  if (!familyCustomerIds.length) {
    return { ok: false, message: "This family has no Stripe billing account yet." }
  }
  if (!targetCustomerId) {
    return { ok: false, message: "Choose one of this family's billing accounts." }
  }

  try {
    await getStripe().customers.createBalanceTransaction(
      targetCustomerId,
      {
        // Negative balance is credit in Stripe.
        amount: -cents,
        currency: "usd",
        description,
        metadata: { added_by: actor.userId, parent_id: parentId },
      },
      { idempotencyKey: `family-credit:${requestId}` }
    )
  } catch (error) {
    console.error("Account credit could not be added", error)
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Stripe could not add the credit.",
    }
  }

  await logActivity({
    actorUserId: actor.userId,
    action: "billing.credit_added",
    entityType: "parent",
    entityId: parentId,
    summary: `Added ${formatBillingMoney(cents, "usd")} credit for ${familyLabel(parent)}: ${description}`,
    details: { amountCents: cents, customerId: targetCustomerId, requestId },
  })

  revalidatePath(`/account/admin/customers/${parentId}`)
  return { ok: true, message: `${formatBillingMoney(cents, "usd")} credit added.` }
}
