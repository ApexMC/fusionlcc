import "server-only"

import { getAccountSession, normalizeFamilyAccessLevel, type FamilyAccessLevel } from "@/lib/account/auth"
import { fetchAllRows, isSchemaCompatibilityError } from "@/lib/account/pagination"
import type { LinkedFamily } from "@/lib/account/parent-enrollments"
import { createAdminClient } from "@/lib/supabase/admin"

export type AuthorizedAccount = {
  accountId: string
  name: string
  email: string | null
  phone: string | null
  accessLevel: FamilyAccessLevel
}

export async function getAuthorizedAccounts(): Promise<AuthorizedAccount[]> {
  const session = await getAccountSession()
  if (!session?.isParent) throw new Error("Parent access is required.")
  return getAuthorizedAccountsForFamily(session.primaryUserId ?? session.userId)
}

/** Accounts linked to a family's primary user. Callers check access first. */
export async function getAuthorizedAccountsForFamily(primaryUserId: string): Promise<AuthorizedAccount[]> {
  const admin = createAdminClient()
  type Link = { account_id: string | number; authorized_user_id: string; access_level?: string | null }
  const readLinks = (columns: string) => fetchAllRows<Link>((from, to) =>
    admin.from("AuthorizedAccounts")
      .select(columns, { count: from === 0 ? "exact" : undefined })
      .eq("primary_user_id", primaryUserId)
      .order("account_id")
      .range(from, to)
  )
  let links: Link[]
  try {
    links = await readLinks("account_id,authorized_user_id,access_level")
  } catch (error) {
    // Before the access-level migration, every link has full access.
    if (!isSchemaCompatibilityError(error)) throw error
    links = await readLinks("account_id,authorized_user_id")
  }
  return Promise.all(links.map(async link => {
    const { data, error } = await admin.auth.admin.getUserById(link.authorized_user_id)
    if (error && error.code !== "user_not_found") throw new Error(error.message)
    const user = data.user
    const metadata = user?.user_metadata ?? {}
    const name = [metadata.first_name, metadata.last_name]
      .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
      .join(" ").trim()
    return {
      accountId: String(link.account_id),
      name: name || user?.email || "Unavailable account",
      email: user?.email ?? null,
      phone: typeof metadata.phone === "string" ? metadata.phone.trim() || user?.phone || null : user?.phone ?? null,
      accessLevel: normalizeFamilyAccessLevel(link.access_level),
    }
  }))
}

/**
 * The family this user is an authorized account on, or null for a primary
 * parent. Callers check access first.
 */
export async function getLinkedFamilyForUser(
  userId: string
): Promise<(LinkedFamily & { accessLevel: FamilyAccessLevel }) | null> {
  const admin = createAdminClient()
  // Select every column: access_level is missing until its migration runs.
  const { data: link, error } = await admin.from("AuthorizedAccounts").select("*")
    .eq("authorized_user_id", userId)
    .maybeSingle<{ primary_user_id: string; access_level?: string | null }>()
  if (error) throw new Error(error.message)
  if (!link) return null

  const { data: primary, error: primaryError } = await admin.from("Parents")
    .select("parent_id,first_name,last_name")
    .eq("user_id", link.primary_user_id)
    .maybeSingle<{ parent_id: string | number; first_name: string | null; last_name: string | null }>()
  if (primaryError) throw new Error(primaryError.message)
  if (!primary) return null

  return {
    parentId: String(primary.parent_id),
    name: [primary.first_name, primary.last_name].filter(Boolean).join(" ") || `Family #${primary.parent_id}`,
    accessLevel: normalizeFamilyAccessLevel(link.access_level),
  }
}
