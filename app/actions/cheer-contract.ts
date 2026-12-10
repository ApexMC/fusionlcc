"use server"

import { revalidatePath } from "next/cache"

import { logActivity } from "@/lib/account/activity-log"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { isMissingTableError } from "@/lib/account/schema-errors"
import { contractLimits, getContractIssues, isSameContract, parseContractContent } from "@/lib/cheer/contract-content"
import { contractMigrationNotice, getContractDraft, getPublishedContract } from "@/lib/cheer/contracts"
import { createAdminClient } from "@/lib/supabase/admin"

type ActionResult = { ok: boolean; message: string }

const staleDraftMessage =
  "This draft was changed or published in another window. Reload the page to get the latest copy."

async function requireAdmin() {
  try {
    return requireAdminSession(await getAccountSession())
  } catch {
    return null
  }
}

function isRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0
}

/** Opens the current draft, or starts one from the published contract. */
export async function startCheerContractDraft(): Promise<ActionResult> {
  const actor = await requireAdmin()
  if (!actor) return { ok: false, message: "Only owners and admins can edit the cheer contract." }

  const published = await getPublishedContract()
  if (!published) return { ok: false, message: contractMigrationNotice }

  const { error } = await createAdminClient().from("CheerContractVersions").insert({
    version_number: published.versionNumber + 1,
    status: "draft",
    content: published.content,
    created_by: actor.userId,
    updated_by: actor.userId,
  })

  // 23505: someone already started this draft, so open theirs.
  if (error?.code === "23505") return { ok: true, message: "Draft opened." }
  if (error) {
    return { ok: false, message: isMissingTableError(error) ? contractMigrationNotice : error.message }
  }

  await logActivity({
    actorUserId: actor.userId,
    action: "cheer_contract.draft_started",
    entityType: "cheer_contract",
    summary: `Started a draft of cheer contract version ${published.versionNumber + 1}`,
  })
  revalidatePath("/account/admin/contract", "layout")
  return { ok: true, message: "Draft started." }
}

export async function saveCheerContractDraft({
  versionId,
  revision,
  content,
}: {
  versionId: string
  revision: number
  content: unknown
}): Promise<ActionResult & { revision?: number; conflict?: boolean }> {
  const actor = await requireAdmin()
  if (!actor) return { ok: false, message: "Only owners and admins can edit the cheer contract." }
  if (typeof versionId !== "string" || !isRevision(revision)) {
    return { ok: false, message: "Reload the page and try again." }
  }

  const parsed = parseContractContent(content)
  if (parsed.error !== null) return { ok: false, message: parsed.error }

  const { data, error } = await createAdminClient()
    .from("CheerContractVersions")
    .update({
      content: parsed.content,
      revision: revision + 1,
      updated_by: actor.userId,
      updated_at: new Date().toISOString(),
    })
    .eq("version_id", versionId)
    .eq("status", "draft")
    .eq("revision", revision)
    .select("revision")
    .maybeSingle<{ revision: number }>()

  if (error) return { ok: false, message: error.message }
  if (!data) return { ok: false, conflict: true, message: staleDraftMessage }

  // Without this, the browser's Back button reopens the editor with the copy
  // from before this save.
  revalidatePath("/account/admin/contract", "layout")
  return { ok: true, message: "Draft saved.", revision: data.revision }
}

export async function discardCheerContractDraft(versionId: string): Promise<ActionResult> {
  const actor = await requireAdmin()
  if (!actor) return { ok: false, message: "Only owners and admins can edit the cheer contract." }
  if (typeof versionId !== "string") return { ok: false, message: "Reload the page and try again." }

  const { data, error } = await createAdminClient()
    .from("CheerContractVersions")
    .delete()
    .eq("version_id", versionId)
    .eq("status", "draft")
    .select("version_number")
    .maybeSingle<{ version_number: number }>()

  if (error) return { ok: false, message: error.message }
  if (!data) return { ok: false, message: staleDraftMessage }

  await logActivity({
    actorUserId: actor.userId,
    action: "cheer_contract.draft_discarded",
    entityType: "cheer_contract",
    summary: `Discarded the draft of cheer contract version ${data.version_number}`,
  })
  revalidatePath("/account/admin/contract", "layout")
  return { ok: true, message: "The published contract was not changed." }
}

export async function publishCheerContractDraft({
  versionId,
  revision,
  requiresSignature,
  changeSummary,
}: {
  versionId: string
  revision: number
  /** True asks every family to sign again; false keeps existing signatures. */
  requiresSignature: boolean
  changeSummary: string
}): Promise<ActionResult> {
  const actor = await requireAdmin()
  if (!actor) return { ok: false, message: "Only owners and admins can publish the cheer contract." }
  if (typeof versionId !== "string" || !isRevision(revision)) {
    return { ok: false, message: "Reload the page and try again." }
  }
  if (typeof requiresSignature !== "boolean") {
    return { ok: false, message: "Choose whether families need to sign again." }
  }

  const summary = typeof changeSummary === "string" ? changeSummary.trim() : ""
  if (summary.length > contractLimits.changeSummary) {
    return { ok: false, message: `Keep the summary under ${contractLimits.changeSummary} characters.` }
  }
  if (requiresSignature && !summary) {
    return { ok: false, message: "Tell families what changed before asking them to sign again." }
  }

  const [draft, published] = await Promise.all([getContractDraft(), getPublishedContract()])
  if (!draft || draft.versionId !== versionId || draft.revision !== revision) {
    return { ok: false, message: staleDraftMessage }
  }

  const issues = getContractIssues(draft.content)
  if (issues.length) return { ok: false, message: issues.join(" ") }
  if (published && isSameContract(draft.content, published.content)) {
    return { ok: false, message: "This draft matches the published contract, so there is nothing to publish." }
  }

  const { data, error } = await createAdminClient().rpc("publish_cheer_contract", {
    p_version_id: versionId,
    p_revision: revision,
    p_requires_signature: requiresSignature,
    p_change_summary: summary,
    p_actor: actor.userId,
  })

  if (error) return { ok: false, message: error.message }
  if (typeof data !== "number" || data < 0) return { ok: false, message: staleDraftMessage }

  await logActivity({
    actorUserId: actor.userId,
    action: "cheer_contract.published",
    entityType: "cheer_contract",
    entityId: versionId,
    summary: requiresSignature
      ? `Published cheer contract version ${draft.versionNumber} and asked families to sign again`
      : `Published cheer contract version ${draft.versionNumber}; existing signatures kept`,
    details: { versionNumber: draft.versionNumber, requiresSignature, changeSummary: summary, signaturesReset: data },
  })

  // Parent dashboards, admin counts, and the contract pages all show it.
  revalidatePath("/account", "layout")
  return {
    ok: true,
    message: requiresSignature
      ? `Version ${draft.versionNumber} is live. ${data === 1 ? "1 enrollment needs" : `${data} enrollments need`} a new signature.`
      : `Version ${draft.versionNumber} is live. Existing signatures were kept.`,
  }
}
