import "server-only"

import { cache } from "react"

import type { AccountSession } from "@/lib/account/auth"
import { isMissingSchemaError } from "@/lib/account/schema-errors"
import { createAdminClient } from "@/lib/supabase/admin"

export type AssignmentProgram = "class" | "cheer"

export type ScheduleCoachAssignment = {
  program: AssignmentProgram
  scheduleId: string
  coachUserId: string
}

type AssignmentRow = { program: AssignmentProgram; schedule_id: string; coach_user_id: string }

/** All assignments; `available` is false until the migration has been applied. */
export const fetchScheduleCoachAssignments = cache(async () => {
  const { data, error } = await createAdminClient()
    .from("ScheduleCoaches")
    .select("program,schedule_id,coach_user_id")
    .order("program")
    .order("schedule_id")
    .limit(5000)

  if (error) {
    if (isMissingSchemaError(error)) {
      return { available: false, assignments: [] as ScheduleCoachAssignment[] }
    }
    throw new Error(error.message)
  }

  return {
    available: true,
    assignments: ((data ?? []) as AssignmentRow[]).map((row) => ({
      program: row.program,
      scheduleId: String(row.schedule_id),
      coachUserId: row.coach_user_id,
    })),
  }
})

export type CoachScope =
  | { kind: "all"; reason: "staff" | "not-configured" }
  | { kind: "assigned"; classScheduleIds: Set<string>; cheerScheduleIds: Set<string> }

/**
 * Which sessions a staff member may see and record. Admins and owners see
 * everything. Coaches see everything only until the gym assigns any coach to
 * any schedule; from then on they see only their assigned schedules.
 */
export async function getCoachScope(session: Pick<AccountSession, "userId" | "isAdmin" | "isOwner">): Promise<CoachScope> {
  if (session.isAdmin || session.isOwner) return { kind: "all", reason: "staff" }

  const { available, assignments } = await fetchScheduleCoachAssignments()
  if (!available || !assignments.length) return { kind: "all", reason: "not-configured" }

  const mine = assignments.filter((assignment) => assignment.coachUserId === session.userId)
  return {
    kind: "assigned",
    classScheduleIds: new Set(mine.filter((item) => item.program === "class").map((item) => item.scheduleId)),
    cheerScheduleIds: new Set(mine.filter((item) => item.program === "cheer").map((item) => item.scheduleId)),
  }
}

export function scopeAllows(scope: CoachScope, program: AssignmentProgram, scheduleId: string | null | undefined) {
  if (scope.kind === "all") return true
  if (!scheduleId) return false
  return (program === "class" ? scope.classScheduleIds : scope.cheerScheduleIds).has(String(scheduleId))
}

/** Server-side check before a coach saves attendance for a session. */
export async function assertSessionInCoachScope(
  session: Pick<AccountSession, "userId" | "isAdmin" | "isOwner">,
  program: AssignmentProgram,
  sessionId: string
) {
  const scope = await getCoachScope(session)
  if (scope.kind === "all") return

  const table = program === "class" ? "ClassSessions" : "CheerSessions"
  const { data, error } = await createAdminClient()
    .from(table)
    .select("schedule_id")
    .eq("session_id", sessionId)
    .maybeSingle<{ schedule_id: string | number | null }>()

  if (error) throw new Error(error.message)
  if (!data || !scopeAllows(scope, program, data.schedule_id == null ? null : String(data.schedule_id))) {
    throw new Error("This session is not on a schedule assigned to you. Ask an admin to assign it.")
  }
}

/** Coach names per schedule for admin views, keyed by `${program}:${scheduleId}`. */
export async function getAssignedCoachIdsBySchedule() {
  const { available, assignments } = await fetchScheduleCoachAssignments()
  const bySchedule = new Map<string, string[]>()
  for (const assignment of assignments) {
    const key = `${assignment.program}:${assignment.scheduleId}`
    bySchedule.set(key, [...(bySchedule.get(key) ?? []), assignment.coachUserId])
  }
  return { available, bySchedule }
}
