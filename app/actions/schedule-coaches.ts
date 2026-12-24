"use server"

import { revalidatePath } from "next/cache"

import { logActivity } from "@/lib/account/activity-log"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { isMissingSchemaError } from "@/lib/account/schema-errors"
import { createAdminClient } from "@/lib/supabase/admin"

type ActionResult = { ok: boolean; message: string }

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Assigns a coach to a class or cheer schedule, or removes them. Once any
 * schedule has a coach, coaches only see and record their own schedules.
 */
export async function setScheduleCoach(input: {
  program: "class" | "cheer"
  scheduleId: string
  coachUserId: string
  assigned: boolean
}): Promise<ActionResult> {
  let session
  try {
    session = requireAdminSession(await getAccountSession())
  } catch {
    return { ok: false, message: "Only admins can assign coaches." }
  }

  if (
    !input ||
    !["class", "cheer"].includes(input.program) ||
    typeof input.scheduleId !== "string" ||
    !/^[\w-]{1,64}$/.test(input.scheduleId) ||
    typeof input.coachUserId !== "string" ||
    !uuidPattern.test(input.coachUserId)
  ) {
    return { ok: false, message: "Choose a schedule and a coach." }
  }

  const db = createAdminClient()
  const scheduleTable = input.program === "class" ? "ClassSchedules" : "CheerSchedules"
  const [{ data: schedule, error: scheduleError }, { data: membership, error: memberError }] = await Promise.all([
    db.from(scheduleTable).select("schedule_id").eq("schedule_id", input.scheduleId).maybeSingle(),
    db.from("organization_members").select("user_id").eq("user_id", input.coachUserId).eq("role", "coach").limit(1).maybeSingle(),
  ])

  if (scheduleError || memberError) return { ok: false, message: (scheduleError ?? memberError)!.message }
  if (!schedule) return { ok: false, message: "That schedule could not be found." }
  if (input.assigned && !membership) return { ok: false, message: "Only coach accounts can be assigned." }

  const row = { program: input.program, schedule_id: input.scheduleId, coach_user_id: input.coachUserId }
  const { error } = input.assigned
    ? await db.from("ScheduleCoaches").upsert(row, { onConflict: "program,schedule_id,coach_user_id", ignoreDuplicates: true })
    : await db
        .from("ScheduleCoaches")
        .delete()
        .eq("program", row.program)
        .eq("schedule_id", row.schedule_id)
        .eq("coach_user_id", row.coach_user_id)

  if (error) {
    return {
      ok: false,
      message: isMissingSchemaError(error)
        ? "Apply the dashboard migration before assigning coaches."
        : error.message,
    }
  }

  await logActivity({
    actorUserId: session.userId,
    action: input.assigned ? "staff.schedule_assigned" : "staff.schedule_unassigned",
    entityType: input.program === "class" ? "class_schedule" : "cheer_schedule",
    entityId: input.scheduleId,
    summary: `${input.assigned ? "Assigned" : "Removed"} a coach ${input.assigned ? "to" : "from"} ${input.program} schedule #${input.scheduleId}`,
    details: { coachUserId: input.coachUserId },
  })
  revalidatePath("/account/admin/schedules")
  revalidatePath("/account/coach/sessions")
  revalidatePath("/account")

  return { ok: true, message: input.assigned ? "Coach assigned." : "Coach removed." }
}
