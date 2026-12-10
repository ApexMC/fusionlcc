"use server"

import { revalidatePath } from "next/cache"

import {
  FamilyPermissionError,
  getAccountSession,
  requireFamilyPermission,
} from "@/lib/account/auth"
import { getParentDashboardData } from "@/lib/account/data"
import { isMissingSchemaError } from "@/lib/account/schema-errors"
import { getDateKeyInTimeZone } from "@/lib/date_keys"
import { createAdminClient } from "@/lib/supabase/admin"

type ActionResult = { ok: boolean; message: string }

const maxReasonLength = 300

function parseSessionKey(sessionKey: string) {
  const match = /^(class|cheer):([A-Za-z0-9-]{1,64})$/.exec(sessionKey.trim())
  return match ? { program: match[1] as "class" | "cheer", sessionId: match[2] } : null
}

/**
 * Finds the session on the family's own calendar, so a report can only be
 * made for an athlete the family owns on a session that athlete attends.
 */
async function findFamilySession(familyUserId: string, sessionKey: string, athleteId: string) {
  const todayDateKey = getDateKeyInTimeZone()
  const { calendar } = await getParentDashboardData(familyUserId, todayDateKey)
  const session = calendar.sessions.find((candidate) => candidate.sessionId === sessionKey)
  const athlete = session?.athletes?.find((candidate) => candidate.athleteId === athleteId)

  return { session, athlete, todayDateKey }
}

function revalidateAbsenceViews() {
  revalidatePath("/account")
  revalidatePath("/account/calendar")
  revalidatePath("/account/admin/sessions")
  revalidatePath("/account/coach/sessions")
}

export async function reportAbsence({
  sessionKey,
  athleteId,
  reason,
}: {
  sessionKey: string
  athleteId: string
  reason: string
}): Promise<ActionResult> {
  try {
    const session = requireFamilyPermission(await getAccountSession(), "manage")
    if (!session.isParent) return { ok: false, message: "Parent access is required." }

    const parsed = parseSessionKey(sessionKey)
    if (!parsed) return { ok: false, message: "Choose a session from your calendar." }

    const familyUserId = session.primaryUserId ?? session.userId
    const { session: calendarSession, athlete, todayDateKey } = await findFamilySession(
      familyUserId,
      sessionKey,
      athleteId
    )

    if (!calendarSession || !athlete) {
      return { ok: false, message: "That athlete is not scheduled for this session." }
    }

    if (calendarSession.sessionDate < todayDateKey) {
      return { ok: false, message: "Absences can only be reported for today or later." }
    }

    if (["canceled", "cancelled"].includes(calendarSession.status.trim().toLowerCase())) {
      return { ok: false, message: "This session is already canceled." }
    }

    const { error } = await createAdminClient()
      .from("AbsenceReports")
      .upsert(
        {
          program: parsed.program,
          session_id: parsed.sessionId,
          athlete_id: athleteId,
          enrollment_id: athlete.enrollmentId,
          family_user_id: familyUserId,
          reported_by: session.userId,
          reason: reason.trim().slice(0, maxReasonLength) || null,
          status: "pending",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "program,session_id,athlete_id" }
      )

    if (error) {
      return {
        ok: false,
        message: isMissingSchemaError(error)
          ? "Absence reporting is not set up yet. Please contact the gym."
          : error.message,
      }
    }

    revalidateAbsenceViews()
    return {
      ok: true,
      message: `${athlete.athleteName}'s absence was reported. Coaches will see it on the roster.`,
    }
  } catch (error) {
    if (error instanceof FamilyPermissionError) return { ok: false, message: error.message }
    return { ok: false, message: error instanceof Error ? error.message : "The absence could not be reported." }
  }
}

export async function withdrawAbsence({
  sessionKey,
  athleteId,
}: {
  sessionKey: string
  athleteId: string
}): Promise<ActionResult> {
  try {
    const session = requireFamilyPermission(await getAccountSession(), "manage")
    const parsed = parseSessionKey(sessionKey)
    if (!parsed || !session.isParent) return { ok: false, message: "Choose a session from your calendar." }

    const familyUserId = session.primaryUserId ?? session.userId
    const { data, error } = await createAdminClient()
      .from("AbsenceReports")
      .update({ status: "withdrawn", updated_at: new Date().toISOString() })
      .eq("program", parsed.program)
      .eq("session_id", parsed.sessionId)
      .eq("athlete_id", athleteId)
      .eq("family_user_id", familyUserId)
      .eq("status", "pending")
      .select("report_id")

    if (error) return { ok: false, message: error.message }
    if (!data?.length) {
      return { ok: false, message: "This absence was already reviewed by a coach and can no longer be withdrawn here." }
    }

    revalidateAbsenceViews()
    return { ok: true, message: "Absence report withdrawn." }
  } catch (error) {
    if (error instanceof FamilyPermissionError) return { ok: false, message: error.message }
    return { ok: false, message: error instanceof Error ? error.message : "The absence report could not be withdrawn." }
  }
}
