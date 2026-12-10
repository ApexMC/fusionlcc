"use server"

import { revalidatePath } from "next/cache"

import { confirmAbsenceReports } from "@/lib/account/absences"
import { logActivity } from "@/lib/account/activity-log"
import { getAccountSession, requireStaffSession } from "@/lib/account/auth"
import { assertSessionInCoachScope } from "@/lib/account/coach-assignments"
import { createAdminClient } from "@/lib/supabase/admin"
import type { ClassSessionAttendanceStatus } from "@/lib/account/types"

type ActionResult = {
  ok: boolean
  message: string
}

type AttendanceUpdate = {
  enrollmentId: string
  athleteId?: string | null
  isMakeup?: boolean
  attendanceStatus: string
  notes?: string
}

const attendanceStatuses = ["present", "absent", "excused", "late"] as const

function isAttendanceStatus(
  value: string
): value is ClassSessionAttendanceStatus {
  return attendanceStatuses.includes(
    value as (typeof attendanceStatuses)[number]
  )
}

function isMissingAttendanceTableError(error: { code?: string; message?: string }) {
  return (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST205" ||
    /ClassSessionAttendance|is_makeup|schema cache|does not exist/i.test(
      error.message ?? ""
    )
  )
}

export async function updateClassSessionAttendanceBatch({
  sessionId,
  attendance,
}: {
  sessionId: string
  attendance: AttendanceUpdate[]
}): Promise<ActionResult & { reviewedAt?: string }> {
  const session = requireStaffSession(await getAccountSession())

  if (!sessionId || !attendance.length) {
    return {
      ok: false,
      message: "Session and attendance records are required.",
    }
  }

  try {
    await assertSessionInCoachScope(session, "class", sessionId)
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "This session is not assigned to you." }
  }

  const normalizedAttendance = attendance.map((entry) => ({
    ...entry,
    isMakeup: entry.isMakeup === true,
    attendanceStatus: entry.attendanceStatus.trim().toLowerCase(),
  }))
  const invalidEntry = normalizedAttendance.find(
    (entry) => !entry.enrollmentId || !isAttendanceStatus(entry.attendanceStatus)
  )

  if (invalidEntry) {
    return {
      ok: false,
      message: "Choose present, unexcused absence, excused absence, or late for every athlete.",
    }
  }

  const reviewedAt = new Date().toISOString()
  const supabase = createAdminClient()
  const { error } = await supabase.from("ClassSessionAttendance").upsert(
    normalizedAttendance.map((entry) => ({
      session_id: sessionId,
      enrollment_id: entry.enrollmentId,
      athlete_id:
        entry.athleteId && entry.athleteId !== "unknown"
          ? entry.athleteId
          : null,
      is_makeup: entry.isMakeup,
      attendance_status: entry.attendanceStatus,
      notes: entry.notes?.trim() || null,
      reviewed_by: session.userId,
      reviewed_at: reviewedAt,
    })),
    { onConflict: "session_id,enrollment_id" }
  )

  if (error) {
    return {
      ok: false,
      message: isMissingAttendanceTableError(error)
        ? "Apply the class session attendance migration before saving attendance."
        : error.message,
    }
  }

  // Saving the roster is how staff confirm parent-reported absences.
  await confirmAbsenceReports(
    "class",
    sessionId,
    normalizedAttendance.flatMap((entry) =>
      entry.athleteId && entry.athleteId !== "unknown" ? [String(entry.athleteId)] : []
    )
  )

  await logActivity({
    actorUserId: session.userId,
    action: "attendance.saved",
    entityType: "attendance",
    entityId: sessionId,
    summary: `Saved class attendance for ${normalizedAttendance.length} athletes (session #${sessionId})`,
    details: { program: "class" },
  })

  revalidatePath("/account", "layout")

  return {
    ok: true,
    message: "Attendance saved.",
    reviewedAt,
  }
}
