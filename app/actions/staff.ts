"use server"

import { revalidatePath } from "next/cache"

import { logActivity } from "@/lib/account/activity-log"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { fetchAllRows } from "@/lib/account/pagination"
import { sendContactEmail } from "@/lib/contact/email"
import { getConfiguredSiteUrl } from "@/lib/site_url"
import { createAdminClient } from "@/lib/supabase/admin"

type StaffAccountPayload = {
  firstName: string
  lastName: string
  email: string
  phone: string
  /** Leave empty to email an invite link instead. */
  password?: string
}

// Supabase Auth has no "disabled" flag; a ban of about 100 years is the
// documented way to stop sign-ins while keeping the account and its history.
const archiveBanDuration = "876000h"

type ActionResult = {
  ok: boolean
  message: string
}

function refreshStaffViews() {
  revalidatePath("/account/admin/staff")
  revalidatePath("/account")
  revalidatePath("/account/admin/time-clock")
}

export async function createStaffAccount(payload: StaffAccountPayload): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const firstName = payload.firstName.trim()
  const lastName = payload.lastName.trim()
  const email = payload.email.trim().toLowerCase()
  const phone = payload.phone.trim()

  if (!firstName || !lastName) {
    return { ok: false, message: "Enter the staff member's first and last name." }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: "Enter a valid email address." }
  }

  const password = payload.password ?? ""
  const sendInvite = !password
  if (!sendInvite && password.length < 8) {
    return { ok: false, message: "Use an initial password with at least 8 characters." }
  }

  const supabase = createAdminClient()
  let createdUserId: string | null = null
  let inviteLink: string | null = null
  const metadata = {
    first_name: firstName,
    last_name: lastName,
    full_name: `${firstName} ${lastName}`,
    phone,
  }

  try {
    if (sendInvite) {
      // Creates the user without a password and returns a one-time link.
      const { data, error } = await supabase.auth.admin.generateLink({
        type: "invite",
        email,
        options: { data: metadata },
      })

      if (error || !data.user) {
        throw new Error(error?.message ?? "The staff invite could not be created.")
      }

      createdUserId = data.user.id
      inviteLink = buildPasswordLink(data.properties.hashed_token, "invite")
    } else {
      const { data, error } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: metadata,
      })

      if (error || !data.user) {
        throw new Error(error?.message ?? "The staff account could not be created.")
      }

      createdUserId = data.user.id
    }

    // The signup trigger creates a parent membership. Only change the new user's
    // default membership, and require a returned row to confirm coach access.
    const { data: memberships, error: membershipError } = await supabase
      .from("organization_members")
      .update({ role: "coach" })
      .eq("user_id", createdUserId)
      .eq("role", "parent")
      .select("user_id")

    if (membershipError || !memberships?.length) {
      throw new Error(
        membershipError?.message ?? "The new account's coach membership could not be assigned."
      )
    }
  } catch (error) {
    if (createdUserId) {
      // Auth creation and the membership update use separate APIs. Compensate
      // for a failed role update so a failed staff signup cannot remain a parent.
      try {
        const { error: cleanupError } = await supabase.auth.admin.deleteUser(createdUserId)
        if (cleanupError) throw cleanupError
      } catch {
        return {
          ok: false,
          message: "Coach access could not be assigned and the new account could not be removed. Please contact support before trying again.",
        }
      }
    }

    return {
      ok: false,
      message: error instanceof Error ? error.message : "The staff account could not be created.",
    }
  }

  const session = await getAccountSession()
  await logActivity({
    actorUserId: session?.userId,
    action: sendInvite ? "staff.invited" : "staff.created",
    entityType: "staff",
    entityId: createdUserId,
    summary: `${sendInvite ? "Invited" : "Created"} coach ${firstName} ${lastName} (${email})`,
  })
  refreshStaffViews()

  if (inviteLink) {
    const sent = await sendStaffInviteEmail(email, firstName, inviteLink, false)
    return sent
      ? { ok: true, message: `Invite sent to ${email}. The link lets them choose a password and sign in.` }
      : { ok: false, message: "The coach account was created, but the invite email could not be sent. Use Resend invite after checking email settings." }
  }

  return {
    ok: true,
    message: "Staff account created with coach access. Share the email and initial password with the staff member.",
  }
}

function buildPasswordLink(hashedToken: string, type: "invite" | "recovery") {
  const site = getConfiguredSiteUrl() ?? "https://fusionlcc.com"
  const params = new URLSearchParams({ token_hash: hashedToken, type, next: "/reset-password" })
  return `${site}/auth/callback?${params}`
}

async function sendStaffInviteEmail(email: string, firstName: string, link: string, reminder: boolean) {
  try {
    await sendContactEmail({
      to: email,
      subject: reminder ? "Your Fusion LCC staff invite" : "You're invited to the Fusion LCC staff portal",
      message: [
        `Hi ${firstName || "there"},`,
        "",
        reminder
          ? "Here is a new link to set up your Fusion LCC staff account."
          : "You have been added as a coach on the Fusion LCC staff portal.",
        "Open this link to choose a password and sign in. It works once and expires soon.",
        "",
        link,
        "",
        "If you were not expecting this email, you can ignore it.",
      ].join("\n"),
    })
    return true
  } catch (error) {
    console.error("Staff invite email could not be sent", error)
    return false
  }
}

async function loadCoachTarget(userId: string, actorUserId: string) {
  const targetUserId = userId.trim()
  if (!targetUserId) return { error: "Choose a coach account first." } as const
  if (targetUserId === actorUserId) return { error: "You cannot change your own account here." } as const

  const supabase = createAdminClient()
  const memberships = await fetchAllRows<{ role: string }>((from, to) =>
    supabase
      .from("organization_members")
      .select("role", { count: from === 0 ? "exact" : undefined })
      .eq("user_id", targetUserId)
      .order("role", { ascending: true })
      .range(from, to)
  )

  if (!memberships.some((membership) => membership.role === "coach")) {
    return { error: "Only coach accounts can be changed here." } as const
  }
  if (memberships.some((membership) => ["owner", "admin"].includes(membership.role))) {
    return { error: "Owner and admin accounts cannot be changed here." } as const
  }

  return { targetUserId, supabase } as const
}

/** Emails a fresh set-password link to a coach who has not signed in yet. */
export async function resendStaffInvite(userId: string): Promise<ActionResult> {
  const session = requireAdminSession(await getAccountSession())
  const target = await loadCoachTarget(userId, session.userId)
  if ("error" in target) return { ok: false, message: target.error ?? "Choose a coach account." }

  const { data, error } = await target.supabase.auth.admin.getUserById(target.targetUserId)
  if (error || !data.user?.email) return { ok: false, message: "This coach has no email address." }

  const user = data.user
  const { data: link, error: linkError } = await target.supabase.auth.admin.generateLink({
    type: "recovery",
    email: user.email!,
  })
  if (linkError) return { ok: false, message: linkError.message }

  const firstName = typeof user.user_metadata?.first_name === "string" ? user.user_metadata.first_name : ""
  const sent = await sendStaffInviteEmail(user.email!, firstName, buildPasswordLink(link.properties.hashed_token, "recovery"), true)
  if (!sent) return { ok: false, message: "The invite email could not be sent. Check email settings and try again." }

  await logActivity({
    actorUserId: session.userId,
    action: "staff.invite_resent",
    entityType: "staff",
    entityId: target.targetUserId,
    summary: `Resent the staff invite to ${user.email}`,
  })
  return { ok: true, message: `A new invite link was sent to ${user.email}.` }
}

/**
 * Archives or restores a coach. Archived coaches cannot sign in, but their
 * attendance, time-clock, and activity history stay intact.
 */
export async function setCoachArchived(userId: string, archived: boolean): Promise<ActionResult> {
  const session = requireAdminSession(await getAccountSession())
  const target = await loadCoachTarget(userId, session.userId)
  if ("error" in target) return { ok: false, message: target.error ?? "Choose a coach account." }

  const { data, error } = await target.supabase.auth.admin.updateUserById(target.targetUserId, {
    ban_duration: archived ? archiveBanDuration : "none",
  })
  if (error) return { ok: false, message: error.message }

  await logActivity({
    actorUserId: session.userId,
    action: archived ? "staff.archived" : "staff.restored",
    entityType: "staff",
    entityId: target.targetUserId,
    summary: `${archived ? "Archived" : "Restored"} coach ${data.user?.email ?? target.targetUserId.slice(0, 8)}`,
  })
  refreshStaffViews()

  return {
    ok: true,
    message: archived
      ? "Coach archived. They can no longer sign in, and their history is kept."
      : "Coach restored. They can sign in again.",
  }
}

export async function deleteCoachAccount(userId: string): Promise<ActionResult> {
  const session = requireAdminSession(await getAccountSession())
  const targetUserId = userId.trim()

  if (!targetUserId) {
    return { ok: false, message: "Choose a coach account before deleting." }
  }

  if (targetUserId === session.userId) {
    return { ok: false, message: "You cannot delete your own account here." }
  }

  const supabase = createAdminClient()

  try {
    const memberships = await fetchAllRows<{ role: string }>((from, to) =>
      supabase
        .from("organization_members")
        .select("role", { count: from === 0 ? "exact" : undefined })
        .eq("user_id", targetUserId)
        .order("role", { ascending: true })
        .range(from, to)
    )

    if (!memberships.some((membership) => membership.role === "coach")) {
      return { ok: false, message: "Only coach accounts can be deleted here." }
    }

    if (memberships.some((membership) => ["owner", "admin"].includes(membership.role))) {
      return { ok: false, message: "Owner and admin accounts cannot be deleted here." }
    }

    // Deleting is permanent, so require the account to be archived first.
    const { data: existing, error: lookupError } = await supabase.auth.admin.getUserById(targetUserId)
    if (!lookupError && existing.user) {
      const bannedUntil = existing.user.banned_until ? Date.parse(existing.user.banned_until) : NaN
      if (!(Number.isFinite(bannedUntil) && bannedUntil > Date.now())) {
        return { ok: false, message: "Archive this coach before deleting the account." }
      }
    }

    const { error } = await supabase.auth.admin.deleteUser(targetUserId)

    // Allow a retry to finish membership cleanup if Auth deletion already
    // succeeded on an earlier request. Other Auth errors leave memberships alone.
    if (error && error.code !== "user_not_found") {
      return { ok: false, message: error.message }
    }

    let membershipCleanupFailed = false
    try {
      const { error: membershipError } = await supabase
        .from("organization_members")
        .delete()
        .eq("user_id", targetUserId)
      membershipCleanupFailed = Boolean(membershipError)
    } catch {
      membershipCleanupFailed = true
    }

    refreshStaffViews()

    if (membershipCleanupFailed) {
      return {
        ok: false,
        message: "The sign-in account was deleted, but its staff membership could not be removed. Please retry deletion to finish.",
      }
    }

    await logActivity({
      actorUserId: session.userId,
      action: "staff.deleted",
      entityType: "staff",
      entityId: targetUserId,
      summary: `Deleted archived coach account ${existing?.user?.email ?? targetUserId.slice(0, 8)}`,
    })
    return { ok: true, message: "Coach account deleted." }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "The coach account could not be deleted.",
    }
  }
}
