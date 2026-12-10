import "server-only"

import { getAccountSession } from "@/lib/account/auth"
import { isMissingTableError } from "@/lib/account/schema-errors"
import { createAdminClient } from "@/lib/supabase/admin"

export type ActivityEntityType =
  | "enrollment"
  | "cheer_enrollment"
  | "cheer_contract"
  | "class_schedule"
  | "cheer_schedule"
  | "session"
  | "parent"
  | "athlete"
  | "staff"
  | "billing"
  | "announcement"
  | "message"
  | "family_note"
  | "dead_period"
  | "time_clock"
  | "attendance"

export type ActivityEntry = {
  activityId: string
  actorUserId: string | null
  action: string
  entityType: string
  entityId: string | null
  summary: string
  details: Record<string, unknown>
  createdAt: string
}

type ActivityRow = {
  activity_id: string
  actor_user_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  summary: string
  details: Record<string, unknown> | null
  created_at: string
}

/**
 * Records an admin action. Logging never blocks or fails the action itself:
 * errors (including a missing ActivityLog table) are reported and swallowed.
 */
export async function logActivity({
  actorUserId,
  action,
  entityType,
  entityId,
  summary,
  details,
}: {
  actorUserId: string | null | undefined
  action: string
  entityType: ActivityEntityType
  entityId?: string | number | null
  summary: string
  details?: Record<string, unknown>
}) {
  try {
    const { error } = await createAdminClient().from("ActivityLog").insert({
      actor_user_id: actorUserId ?? null,
      action,
      entity_type: entityType,
      entity_id: entityId === null || entityId === undefined ? null : String(entityId),
      summary: summary.slice(0, 500),
      details: details ?? {},
    })

    if (error && !isMissingTableError(error)) {
      console.error("Activity log entry could not be written.", error)
    }
  } catch (error) {
    console.error("Activity log entry could not be written.", error)
  }
}

export async function getActivityEntries({
  limit = 100,
  before,
  entityType,
  entityId,
}: {
  limit?: number
  before?: string | null
  entityType?: string | null
  entityId?: string | null
} = {}): Promise<{ entries: ActivityEntry[]; available: boolean }> {
  let query = createAdminClient()
    .from("ActivityLog")
    .select("activity_id,actor_user_id,action,entity_type,entity_id,summary,details,created_at")
    .order("created_at", { ascending: false })
    .order("activity_id", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 200))

  if (before) query = query.lt("created_at", before)
  if (entityType) query = query.eq("entity_type", entityType)
  if (entityId) query = query.eq("entity_id", entityId)

  const { data, error } = await query

  if (error) {
    if (isMissingTableError(error)) return { entries: [], available: false }
    throw new Error(error.message)
  }

  return {
    available: true,
    entries: ((data ?? []) as ActivityRow[]).map((row) => ({
      activityId: row.activity_id,
      actorUserId: row.actor_user_id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      summary: row.summary,
      details: row.details ?? {},
      createdAt: row.created_at,
    })),
  }
}

type ActivityDetails = {
  action: string
  entityType: ActivityEntityType
  entityId?: string | number | null
  summary: string
  details?: Record<string, unknown>
}

/**
 * Logs a successful admin action as the signed-in user and returns its result
 * unchanged. Failed results are not logged. The entry is a function so it is
 * only built after success: building it from unvalidated input could throw
 * and hide the action's own error message.
 */
export async function logAdminResult<T extends { ok: boolean }>(
  result: T,
  buildEntry: (result: T) => ActivityDetails
): Promise<T> {
  if (!result.ok) return result

  try {
    const session = await getAccountSession()
    await logActivity({
      actorUserId: session?.userId,
      ...buildEntry(result),
    })
  } catch (error) {
    console.error("Activity log entry could not be written.", error)
  }

  return result
}
