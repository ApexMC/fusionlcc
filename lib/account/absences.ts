import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { isMissingSchemaError } from "@/lib/account/schema-errors"

export type AbsenceProgram = "class" | "cheer"

export type AbsenceReport = {
  reportId: string
  program: AbsenceProgram
  sessionId: string
  athleteId: string
  enrollmentId: string | null
  reason: string | null
  status: "pending" | "confirmed"
  createdAt: string
}

type AbsenceReportRow = {
  report_id: string
  program: AbsenceProgram
  session_id: string
  athlete_id: string
  enrollment_id: string | null
  reason: string | null
  status: string
  created_at: string
}

const absenceSelect = "report_id,program,session_id,athlete_id,enrollment_id,reason,status,created_at"

export function absenceKey(program: AbsenceProgram, sessionId: string, athleteId: string) {
  return `${program}:${sessionId}:${athleteId}`
}

function toAbsenceReport(row: AbsenceReportRow): AbsenceReport {
  return {
    reportId: row.report_id,
    program: row.program,
    sessionId: String(row.session_id),
    athleteId: String(row.athlete_id),
    enrollmentId: row.enrollment_id === null ? null : String(row.enrollment_id),
    reason: row.reason,
    status: row.status === "confirmed" ? "confirmed" : "pending",
    createdAt: row.created_at,
  }
}

function chunk<T>(values: T[], size = 100) {
  const chunks: T[][] = []
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size))
  }
  return chunks
}

/** Reports a family has made that are still in effect, keyed by absenceKey(). */
export async function fetchFamilyAbsenceReports(familyUserId: string) {
  const { data, error } = await createAdminClient()
    .from("AbsenceReports")
    .select(absenceSelect)
    .eq("family_user_id", familyUserId)
    .neq("status", "withdrawn")
    .order("created_at", { ascending: false })
    .limit(500)

  if (error) {
    if (isMissingSchemaError(error)) return new Map<string, AbsenceReport>()
    throw new Error(error.message)
  }

  return new Map(
    ((data ?? []) as AbsenceReportRow[]).map((row) => {
      const report = toAbsenceReport(row)
      return [absenceKey(report.program, report.sessionId, report.athleteId), report]
    })
  )
}

/** Parent-reported absences for staff rosters, keyed by absenceKey(). */
export async function fetchSessionAbsenceReports(
  program: AbsenceProgram,
  sessionIds?: string[]
) {
  const reports = new Map<string, AbsenceReport>()
  const supabase = createAdminClient()
  const batches = sessionIds ? chunk(Array.from(new Set(sessionIds))) : [null]

  for (const batch of batches) {
    if (batch && !batch.length) continue
    let query = supabase
      .from("AbsenceReports")
      .select(absenceSelect)
      .eq("program", program)
      .neq("status", "withdrawn")
      .order("created_at", { ascending: false })
      .limit(2000)

    if (batch) query = query.in("session_id", batch)

    const { data, error } = await query

    if (error) {
      if (isMissingSchemaError(error)) return reports
      throw new Error(error.message)
    }

    for (const row of (data ?? []) as AbsenceReportRow[]) {
      const report = toAbsenceReport(row)
      reports.set(absenceKey(program, report.sessionId, report.athleteId), report)
    }
  }

  return reports
}

/** Called when staff save attendance: the parent's report has been reviewed. */
export async function confirmAbsenceReports(
  program: AbsenceProgram,
  sessionId: string,
  athleteIds: string[]
) {
  if (!athleteIds.length) return

  const { error } = await createAdminClient()
    .from("AbsenceReports")
    .update({ status: "confirmed", updated_at: new Date().toISOString() })
    .eq("program", program)
    .eq("session_id", sessionId)
    .eq("status", "pending")
    .in("athlete_id", athleteIds)

  if (error && !isMissingSchemaError(error)) {
    console.error("Absence reports could not be marked confirmed.", error)
  }
}

export function formatAbsenceNote(report: Pick<AbsenceReport, "reason">) {
  const reason = report.reason?.trim()
  return reason ? `Parent reported absence: ${reason}` : "Parent reported absence"
}
