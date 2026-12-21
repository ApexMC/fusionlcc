"use server"

import { logActivity } from "@/lib/account/activity-log"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { getAudienceOptions, parseFamilyAudience, resolveAudienceEmails } from "@/lib/account/family-audiences"
import { sendBulkFamilyEmail } from "@/lib/contact/email"
import { familyAnnouncementMessage } from "@/lib/contact/messages"

type ActionResult = { ok: boolean; message: string; recipientCount?: number }

async function requireAdmin() {
  try {
    return requireAdminSession(await getAccountSession())
  } catch {
    return null
  }
}

/** How many families a message would reach, before sending. */
export async function previewFamilyAudience(audienceValue: string): Promise<ActionResult> {
  if (!(await requireAdmin())) return { ok: false, message: "Only admins can message families." }
  const audience = parseFamilyAudience(audienceValue)
  if (!audience) return { ok: false, message: "Choose who should receive the message." }

  try {
    const emails = await resolveAudienceEmails(audience)
    return {
      ok: true,
      recipientCount: emails.length,
      message: emails.length
        ? `${emails.length.toLocaleString()} ${emails.length === 1 ? "family" : "families"} will receive this message.`
        : "No families with an email address match this group.",
    }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "The group could not be loaded." }
  }
}

export async function sendFamilyMessage({
  audience: audienceValue,
  subject,
  body,
}: {
  audience: string
  subject: string
  body: string
}): Promise<ActionResult> {
  const actor = await requireAdmin()
  if (!actor) return { ok: false, message: "Only admins can message families." }

  const audience = parseFamilyAudience(audienceValue)
  const trimmedSubject = typeof subject === "string" ? subject.trim().replace(/\s+/g, " ") : ""
  const trimmedBody = typeof body === "string" ? body.trim() : ""

  if (!audience) return { ok: false, message: "Choose who should receive the message." }
  if (!trimmedSubject || trimmedSubject.length > 150) return { ok: false, message: "Add a subject under 150 characters." }
  if (!trimmedBody || trimmedBody.length > 10000) return { ok: false, message: "Write a message under 10,000 characters." }

  let emails: string[]
  try {
    emails = await resolveAudienceEmails(audience)
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "The group could not be loaded." }
  }

  if (!emails.length) return { ok: false, message: "No families with an email address match this group." }

  const { sent, error } = await sendBulkFamilyEmail({
    recipients: emails,
    message: familyAnnouncementMessage(trimmedSubject, trimmedBody),
  })

  if (error) {
    console.error("Family message failed", error)
    await logActivity({
      actorUserId: actor.userId,
      action: "message.partial",
      entityType: "message",
      summary: `Message "${trimmedSubject}" stopped after ${sent} of ${emails.length} families`,
      details: { audience, sent, total: emails.length },
    })
    return {
      ok: false,
      recipientCount: sent,
      message: sent
        ? `Sent to ${sent} of ${emails.length} families before the mail server failed. Check the email settings before resending.`
        : "The message could not be sent. Check the email settings.",
    }
  }

  const label = (await getAudienceOptions()).find((option) => option.value === audience)?.label ?? audience
  await logActivity({
    actorUserId: actor.userId,
    action: "message.sent",
    entityType: "message",
    summary: `Emailed "${trimmedSubject}" to ${sent} ${sent === 1 ? "family" : "families"} (${label})`,
    details: { audience, recipientCount: sent },
  })

  return { ok: true, recipientCount: sent, message: `Message sent to ${sent.toLocaleString()} ${sent === 1 ? "family" : "families"}.` }
}
