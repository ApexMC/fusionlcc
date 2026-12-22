"use server"

import { revalidatePath } from "next/cache"

import { familyAccessLevels, getAccountSession, getParentForUser, requirePrimaryParentSession, type FamilyAccessLevel } from "@/lib/account/auth"
import { isMissingSchemaError } from "@/lib/account/schema-errors"
import { createAdminClient } from "@/lib/supabase/admin"

type ActionResult = { ok: boolean; message: string }
type AccountPayload = { firstName: string; lastName: string; email: string; phone: string; password: string; accessLevel?: FamilyAccessLevel }

function parseAccessLevel(value: unknown): FamilyAccessLevel | null {
  return familyAccessLevels.find((level) => level === value) ?? null
}

export async function createAuthorizedAccount(payload: AccountPayload): Promise<ActionResult> {
  const session = requirePrimaryParentSession(await getAccountSession())
  const firstName = payload.firstName.trim()
  const lastName = payload.lastName.trim()
  const email = payload.email.trim().toLowerCase()
  const phone = payload.phone.trim()

  if (!firstName || !lastName) return { ok: false, message: "Enter the authorized person's first and last name." }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: "Enter a valid email address." }
  if (payload.password.length < 8) return { ok: false, message: "Use an initial password with at least 8 characters." }
  if (!await getParentForUser(session.userId)) return { ok: false, message: "Your family profile could not be found." }

  const admin = createAdminClient()
  let createdUserId: string | null = null
  try {
    const { data, error } = await admin.auth.admin.createUser({
      email, password: payload.password, email_confirm: true,
      user_metadata: { first_name: firstName, last_name: lastName, full_name: `${firstName} ${lastName}`, phone },
    })
    if (error || !data.user) throw new Error(error?.message ?? "The authorized account could not be created.")
    createdUserId = data.user.id

    // Signup creates the parent membership. Confirm it before granting access.
    const { data: membership, error: membershipError } = await admin.from("organization_members")
      .select("user_id").eq("user_id", createdUserId).eq("role", "parent").maybeSingle()
    if (membershipError || !membership) throw new Error("The new account's parent access could not be confirmed.")

    const accessLevel = parseAccessLevel(payload.accessLevel) ?? "pay"
    let { data: link, error: linkError } = await admin.from("AuthorizedAccounts")
      .insert({ primary_user_id: session.userId, authorized_user_id: createdUserId, access_level: accessLevel })
      .select("account_id").single()
    // Before the access-level migration, links are created with full access.
    if (linkError && isMissingSchemaError(linkError)) {
      ;({ data: link, error: linkError } = await admin.from("AuthorizedAccounts")
        .insert({ primary_user_id: session.userId, authorized_user_id: createdUserId })
        .select("account_id").single())
    }
    if (linkError || !link) throw new Error(linkError?.message ?? "Family access could not be assigned.")
  } catch (error) {
    if (createdUserId) {
      try {
        const { error: unlinkError } = await admin.from("AuthorizedAccounts").delete()
          .eq("primary_user_id", session.userId).eq("authorized_user_id", createdUserId)
        const { error: deleteError } = await admin.auth.admin.deleteUser(createdUserId)
        if (unlinkError || deleteError) throw new Error("Cleanup failed")
      } catch {
        return { ok: false, message: "Account setup failed and cleanup could not be completed. Please contact support before trying again." }
      }
    }
    return { ok: false, message: error instanceof Error ? error.message : "The authorized account could not be created." }
  }
  revalidatePath("/account", "layout")
  return { ok: true, message: "Authorized account created. Share the email and initial password with this person so they can sign in." }
}

export async function revokeAuthorizedAccount(accountId: string): Promise<ActionResult> {
  const session = requirePrimaryParentSession(await getAccountSession())
  if (!/^\d+$/.test(accountId)) return { ok: false, message: "Choose an authorized account." }
  const admin = createAdminClient()
  const { data, error } = await admin.from("AuthorizedAccounts").delete()
    .eq("account_id", accountId).eq("primary_user_id", session.userId)
    .select("account_id").maybeSingle()
  if (error || !data) return { ok: false, message: error?.message ?? "Authorized account was not found on your family account." }
  revalidatePath("/account", "layout")
  return { ok: true, message: "Access to your family account has been removed." }
}

export async function updateAuthorizedAccountAccess(accountId: string, accessLevel: FamilyAccessLevel): Promise<ActionResult> {
  const session = requirePrimaryParentSession(await getAccountSession())
  if (!/^\d+$/.test(accountId)) return { ok: false, message: "Choose an authorized account." }
  const level = parseAccessLevel(accessLevel)
  if (!level) return { ok: false, message: "Choose an access level." }
  const admin = createAdminClient()
  const { data, error } = await admin.from("AuthorizedAccounts").update({ access_level: level })
    .eq("account_id", accountId).eq("primary_user_id", session.userId)
    .select("account_id").maybeSingle()
  if (error) {
    return { ok: false, message: isMissingSchemaError(error)
      ? "Access levels are not set up yet. Please contact the gym." : error.message }
  }
  if (!data) return { ok: false, message: "Authorized account was not found on your family account." }
  revalidatePath("/account", "layout")
  return { ok: true, message: "Access level updated. It applies the next time they load a page." }
}
