"use server"

import { revalidatePath } from "next/cache"

import { getAccountSession, getParentForUser, familyPermissionMessages, hasFamilyPermission } from "@/lib/account/auth"
import { createAdminClient } from "@/lib/supabase/admin"

export async function updateFamilyProfile(fields: { phone: string; address: string; city: string; state: string; zip_code: string }) {
  const session = await getAccountSession()
  if (!session?.isParent) return { ok: false, message: "Parent access is required." }
  if (!hasFamilyPermission(session, "manage")) return { ok: false, message: familyPermissionMessages.manage }
  const primaryUserId = session.primaryUserId ?? session.userId
  const parent = await getParentForUser(primaryUserId)
  if (!parent) return { ok: false, message: "Your family profile could not be found." }
  const admin = createAdminClient()
  const contact = {
    phone: fields.phone.trim(), address: fields.address.trim(), city: fields.city.trim(),
    state: fields.state.trim(), zip_code: fields.zip_code.trim(),
  }
  // Keep the signup/profile synchronization metadata in step with Parents.
  // Only contact fields may change; the caller cannot change credentials.
  const { error: authError } = await admin.auth.admin.updateUserById(primaryUserId, { user_metadata: contact })
  if (authError) return { ok: false, message: "Your family profile could not be updated." }
  const { data, error } = await admin.from("Parents").update(contact)
    .eq("parent_id", parent.parent_id).eq("user_id", primaryUserId).select("parent_id").single()
  if (error || !data) return { ok: false, message: "Your family profile could not be updated." }
  revalidatePath("/account", "layout")
  return { ok: true, message: "Family profile updated." }
}
