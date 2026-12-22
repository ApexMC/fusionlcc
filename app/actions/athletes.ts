"use server"

import { revalidatePath } from "next/cache"

import { getAccountSession, getParentForUser, requireAdminSession, familyPermissionMessages, hasFamilyPermission } from "@/lib/account/auth"
import { getRunningAthleteSubscriptions } from "@/lib/account/family-stripe"
import { createAdminClient } from "@/lib/supabase/admin"
import { logAdminResult } from "@/lib/account/activity-log"

type ActionResult = {
  ok: boolean
  message: string
}

export async function saveFamilyAthlete(payload: {
  athleteId?: number
  firstName: string
  lastName: string
  phone: string
  dob: string
  shirtSize: string
  gender: string
}): Promise<ActionResult> {
  const session = await getAccountSession()
  if (!session?.isParent) return { ok: false, message: "Parent access is required." }
  if (!hasFamilyPermission(session, "manage")) return { ok: false, message: familyPermissionMessages.manage }
  const primaryUserId = session.primaryUserId ?? session.userId
  const parent = await getParentForUser(primaryUserId)
  if (!parent) return { ok: false, message: "Your family profile could not be found." }
  if (!payload.firstName.trim() || !payload.lastName.trim()) return { ok: false, message: "First and last name are required." }
  const admin = createAdminClient()
  const fields = {
    first_name: payload.firstName.trim(), last_name: payload.lastName.trim(),
    phone: payload.phone.trim(), dob: payload.dob || null,
    shirt_size: payload.shirtSize, gender: payload.gender,
  }
  // Updates cannot reassign ownership. Inserts always belong to the family
  // resolved on the server, regardless of any IDs submitted by the browser.
  const query = payload.athleteId === undefined
    ? admin.from("Athletes").insert({ ...fields, user_id: primaryUserId, parent_id: parent.parent_id })
    : admin.from("Athletes").update(fields).eq("athlete_id", payload.athleteId).eq("user_id", primaryUserId)
  const { data, error } = await query.select("athlete_id").single()
  if (error || !data) return { ok: false, message: "The athlete could not be saved to your family account." }
  revalidatePath("/account", "layout")
  revalidatePath("/classes/[className]/register", "page")
  revalidatePath("/competitive-cheer/request-tryout")
  return { ok: true, message: "Athlete saved." }
}

async function deleteAthleteAction(athleteId: string): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  if (!athleteId.trim()) {
    return {
      ok: false,
      message: "Choose an athlete before deleting.",
    }
  }

  // Deleting the athlete does not stop Stripe, which would keep charging the
  // family with no enrollment here to show for it.
  try {
    const running = await getRunningAthleteSubscriptions(athleteId)

    if (running.length) {
      return {
        ok: false,
        message: `Stripe is still billing for this athlete (${running.length} ${running.length === 1 ? "subscription" : "subscriptions"}). Cancel billing in Stripe first, then delete the athlete.`,
      }
    }
  } catch (billingError) {
    console.error("Athlete billing could not be checked before deleting", billingError)
    return { ok: false, message: "This athlete's billing could not be checked, so nothing was deleted. Please try again." }
  }

  const supabase = createAdminClient()
  const { error } = await supabase
    .from("Athletes")
    .delete()
    .eq("athlete_id", athleteId)

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  revalidatePath("/account", "layout")

  return {
    ok: true,
    message: "Athlete deleted.",
  }
}

export async function deleteAthlete(...args: Parameters<typeof deleteAthleteAction>) {
  return logAdminResult(await deleteAthleteAction(...args), () => ({ action: "athlete.deleted", entityType: "athlete", entityId: args[0], summary: `Deleted athlete #${args[0]}` }))
}
