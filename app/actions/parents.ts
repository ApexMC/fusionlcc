"use server"

import { revalidatePath } from "next/cache"

import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { getFamilyCustomerIds } from "@/lib/account/family-stripe"
import { getRunningSubscriptions } from "@/lib/account/subscription-state"
import { createAdminClient } from "@/lib/supabase/admin"
import { logAdminResult } from "@/lib/account/activity-log"

type ActionResult = {
  ok: boolean
  message: string
}

type ParentPayload = {
  firstName: string
  lastName: string
  email: string
  phone: string
  address: string
  city: string
  state: string
  zipCode: string
  balance?: string
}

function normalizeParentPayload(payload: ParentPayload) {
  const balanceText = payload.balance?.replace(/[$,]/g, "").trim()
  const balance =
    balanceText === undefined || balanceText === ""
      ? undefined
      : Number(balanceText)

  if (balance !== undefined && Number.isNaN(balance)) {
    throw new Error("Balance must be a number.")
  }

  return {
    first_name: payload.firstName.trim(),
    last_name: payload.lastName.trim(),
    email: payload.email.trim(),
    phone: payload.phone.trim(),
    address: payload.address.trim(),
    city: payload.city.trim(),
    state: payload.state.trim(),
    zip_code: payload.zipCode.trim(),
    ...(balance === undefined ? {} : { balance }),
  }
}

async function createParentAction(payload: ParentPayload): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  try {
    const supabase = createAdminClient()
    const { error } = await supabase
      .from("Parents")
      .insert(normalizeParentPayload(payload))

    if (error) {
      return {
        ok: false,
        message: error.message,
      }
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Parent could not be created.",
    }
  }

  revalidatePath("/account")

  return {
    ok: true,
    message: "Parent created.",
  }
}

async function updateParentAction({
  parentId,
  ...payload
}: ParentPayload & {
  parentId: string
}): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  try {
    const supabase = createAdminClient()
    const { error } = await supabase
      .from("Parents")
      .update(normalizeParentPayload(payload))
      .eq("parent_id", parentId)

    if (error) {
      return {
        ok: false,
        message: error.message,
      }
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Parent could not be updated.",
    }
  }

  revalidatePath("/account")

  return {
    ok: true,
    message: "Parent updated.",
  }
}

async function deleteParentAction(parentId: string): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const supabase = createAdminClient()

  // Deleting the family does not stop Stripe, which would keep charging them
  // with no account here to show for it.
  try {
    const { data: parent, error: parentError } = await supabase
      .from("Parents")
      .select("parent_id,user_id,stripe_customer_id")
      .eq("parent_id", parentId)
      .maybeSingle<{ parent_id: string | number; user_id: string | null; stripe_customer_id: string | null }>()

    if (parentError) throw new Error(parentError.message)
    if (!parent) return { ok: false, message: "That family could not be found." }

    const running = await getRunningSubscriptions(await getFamilyCustomerIds(parent))

    if (running.length) {
      return {
        ok: false,
        message: `Stripe is still billing this family for ${running.length} ${running.length === 1 ? "subscription" : "subscriptions"}. Cancel billing in Stripe first, then delete the account.`,
      }
    }
  } catch (billingError) {
    console.error("Family billing could not be checked before deleting", billingError)
    return { ok: false, message: "This family's billing could not be checked, so nothing was deleted. Please try again." }
  }

  const { error } = await supabase
    .from("Parents")
    .delete()
    .eq("parent_id", parentId)

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  revalidatePath("/account")

  return {
    ok: true,
    message: "Parent deleted.",
  }
}

export async function createParent(...args: Parameters<typeof createParentAction>) {
  return logAdminResult(await createParentAction(...args), () => ({ action: "parent.created", entityType: "parent", summary: `Created a family account for ${[args[0].firstName, args[0].lastName].filter(Boolean).join(" ") || args[0].email}` }))
}

export async function updateParent(...args: Parameters<typeof updateParentAction>) {
  return logAdminResult(await updateParentAction(...args), () => ({ action: "parent.updated", entityType: "parent", entityId: args[0].parentId, summary: `Updated contact details for ${[args[0].firstName, args[0].lastName].filter(Boolean).join(" ") || `family #${args[0].parentId}`}` }))
}

export async function deleteParent(...args: Parameters<typeof deleteParentAction>) {
  return logAdminResult(await deleteParentAction(...args), () => ({ action: "parent.deleted", entityType: "parent", entityId: args[0], summary: `Deleted family account #${args[0]}` }))
}
