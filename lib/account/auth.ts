import "server-only"

import { cache } from "react"

import createClient from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import type { ParentRecord } from "@/lib/account/types"

type MembershipRole = "owner" | "admin" | "coach" | "parent" | string

type AccountSession = {
  userId: string
  /** The family owner; userId always remains the person who signed in. */
  primaryUserId?: string
  roles: MembershipRole[]
  isAdmin: boolean
  isOwner: boolean
  isCoach: boolean
  isParent: boolean
}

// Memoized per request: pages, helpers, and data loaders all ask for the
// session, and each lookup otherwise repeats the claims and membership reads.
export const getAccountSession = cache(async (): Promise<AccountSession | null> => {
  const supabase = await createClient()
  const { data: claims, error } = await supabase.auth.getClaims()

  if (error || !claims?.claims?.sub) {
    return null
  }

  const userId = claims.claims.sub
  const admin = createAdminClient()
  const { data: memberRecords, error: membershipError } = await admin
    .from("organization_members")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["owner", "admin", "coach", "parent"])

  if (membershipError) throw new Error(membershipError.message)

  const roles = (memberRecords ?? [])
    .map((record) => record.role)
    .filter((role): role is string => typeof role === "string")

  // Resolve only one direct family link. Never inherit staff roles or follow
  // chains of delegated accounts, and never trust editable user metadata.
  let primaryUserId = userId
  if (roles.includes("parent")) {
    const { data: link, error: linkError } = await admin
      .from("AuthorizedAccounts")
      .select("primary_user_id")
      .eq("authorized_user_id", userId)
      .maybeSingle()

    if (linkError) throw new Error(linkError.message)
    if (link) {
      if (!link.primary_user_id || link.primary_user_id === userId) {
        throw new Error("This authorized account has an invalid family link.")
      }
      primaryUserId = link.primary_user_id
    }
  }

  return {
    userId,
    primaryUserId,
    roles,
    isAdmin: roles.includes("admin"),
    isOwner: roles.includes("owner"),
    isCoach: roles.includes("coach"),
    isParent: roles.includes("parent"),
  }
})

export function requirePrimaryParentSession(session: AccountSession | null) {
  if (!session?.isParent || (session.primaryUserId && session.primaryUserId !== session.userId)) {
    throw new Error("Only the primary parent can manage authorized accounts.")
  }
  return session
}

export function requireAdminSession(session: AccountSession | null) {
  if (!session || (!session.isAdmin && !session.isOwner)) {
    throw new Error("Unauthorized")
  }

  return session
}

export function requireStaffSession(session: AccountSession | null) {
  if (!session || (!session.isAdmin && !session.isOwner && !session.isCoach)) {
    throw new Error("Unauthorized")
  }

  return session
}

export async function getParentForUser(userId: string) {
  const admin = createAdminClient()

  const { data, error } = await admin
    .from("Parents")
    .select(
      "parent_id,user_id,first_name,last_name,phone,email,address,city,state,zip_code,balance,stripe_customer_id"
    )
    .eq("user_id", userId)
    .maybeSingle()

  if (!error) {
    return data as ParentRecord | null
  }

  const { data: fallbackData, error: fallbackError } = await admin
    .from("Parents")
    .select(
      "parent_id,user_id,first_name,last_name,phone,email,address,city,state,zip_code,balance"
    )
    .eq("user_id", userId)
    .maybeSingle()

  if (fallbackError) {
    throw new Error(fallbackError.message)
  }

  return fallbackData as ParentRecord | null
}
