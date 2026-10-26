import "server-only"

import { getAccountSession } from "@/lib/account/auth"
import { fetchAllRows } from "@/lib/account/pagination"
import { createAdminClient } from "@/lib/supabase/admin"

export type AuthorizedAccount = {
  accountId: string
  name: string
  email: string | null
  phone: string | null
}

export async function getAuthorizedAccounts(): Promise<AuthorizedAccount[]> {
  const session = await getAccountSession()
  if (!session?.isParent) throw new Error("Parent access is required.")
  const admin = createAdminClient()
  const links = await fetchAllRows<{ account_id: string | number; authorized_user_id: string }>((from, to) =>
    admin.from("AuthorizedAccounts")
      .select("account_id,authorized_user_id", { count: from === 0 ? "exact" : undefined })
      .eq("primary_user_id", session.primaryUserId ?? session.userId)
      .order("account_id")
      .range(from, to)
  )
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
    }
  }))
}
