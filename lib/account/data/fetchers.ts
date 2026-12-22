import "server-only"

import { getCalendarDateRange } from "@/lib/calendar"
import { createAdminClient } from "@/lib/supabase/admin"
import { fetchAllRows, isSchemaCompatibilityError } from "@/lib/account/pagination"
import { OPEN_ENROLLMENT_STATUSES } from "@/lib/account/parent-enrollments"
import type { AthleteRecord, CheerEnrollmentRecord, CheerTeamRecord, ClassRecord, DeadPeriodRecord, EnrollmentRecord, ParentRecord } from "@/lib/account/types"
import { cheerEnrollmentSelect, enrollmentSelectBase, enrollmentSelectWithPayments, type CheerScheduleRow, type CheerSessionRow, type ClassScheduleRow, type ClassSessionAttendanceRow, type ClassSessionRow, type DeadPeriodRow, type ScheduleSeasonRow } from "@/lib/account/data/shared"

/** Pass statuses to read only part of the table, e.g. the active roster. */
export async function fetchEnrollments({ statuses }: { statuses?: string[] } = {}) {
  const supabase = createAdminClient()
  const read = (select: string) =>
    fetchAllRows<EnrollmentRecord>((from, to) => {
      let query = supabase
        .from("Enrollments")
        .select(select, { count: from === 0 ? "exact" : undefined })

      if (statuses) query = query.in("status", statuses)

      return query.order("enrollment_id", { ascending: false }).range(from, to)
    })

  try {
    return await read(enrollmentSelectWithPayments)
  } catch (error) {
    if (!isSchemaCompatibilityError(error)) {
      throw error
    }

    return read(enrollmentSelectBase)
  }
}

export async function fetchCheerEnrollments({ statuses }: { statuses?: string[] } = {}) {
  const supabase = createAdminClient()
  return fetchAllRows<CheerEnrollmentRecord>((from, to) => {
    let query = supabase
      .from("CheerEnrollments")
      .select(cheerEnrollmentSelect, { count: from === 0 ? "exact" : undefined })

    if (statuses) query = query.in("status", statuses)

    return query
      .order("created_at", { ascending: false })
      .order("enrollment_id", { ascending: false })
      .range(from, to)
  })
}

export async function fetchParentAthletes(userId: string) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("Athletes")
    .select(
      "athlete_id,user_id,parent_id,first_name,last_name,dob,phone,shirt_size,Parents(parent_id,user_id,first_name,last_name,phone,email)"
    )
    .eq("user_id", userId)
    .order("last_name", { ascending: true })

  if (error) {
    throw new Error(error.message)
  }

  return (data ?? []) as AthleteRecord[]
}

export async function fetchParentEnrollments(athleteIds: string[]) {
  if (!athleteIds.length) {
    return []
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("Enrollments")
    .select(enrollmentSelectWithPayments)
    .in("athlete_id", athleteIds)
    .order("enrollment_id", { ascending: false })

  if (!error) {
    return (data ?? []) as EnrollmentRecord[]
  }

  const { data: fallbackData, error: fallbackError } = await supabase
    .from("Enrollments")
    .select(enrollmentSelectBase)
    .in("athlete_id", athleteIds)
    .order("enrollment_id", { ascending: false })

  if (fallbackError) {
    throw new Error(fallbackError.message)
  }

  return (fallbackData ?? []) as EnrollmentRecord[]
}

export async function fetchBlockedClassEnrollmentAthleteIds(athleteIds: string[]) {
  if (!athleteIds.length) {
    return []
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("Enrollments")
    .select("athlete_id")
    .in("athlete_id", athleteIds)
    .in("status", OPEN_ENROLLMENT_STATUSES)

  if (error) {
    throw new Error(error.message)
  }

  return Array.from(
    new Set(
      (data ?? []).flatMap((enrollment) =>
        enrollment.athlete_id === null || enrollment.athlete_id === undefined
          ? []
          : [String(enrollment.athlete_id)]
      )
    )
  )
}

export async function fetchBlockedCheerEnrollments(athleteIds: string[]) {
  if (!athleteIds.length) {
    return []
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("CheerEnrollments")
    .select("athlete_id,team_id")
    .in("athlete_id", athleteIds)
    .in("status", OPEN_ENROLLMENT_STATUSES)

  if (error) {
    throw new Error(error.message)
  }

  return data ?? []
}

export async function fetchParentCheerEnrollments(athleteIds: string[]) {
  if (!athleteIds.length) {
    return []
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("CheerEnrollments")
    .select(cheerEnrollmentSelect)
    .in("athlete_id", athleteIds)
    .order("created_at", { ascending: false })

  if (error) {
    throw new Error(error.message)
  }

  return (data ?? []) as CheerEnrollmentRecord[]
}

export async function fetchParents() {
  const supabase = createAdminClient()

  try {
    return await fetchAllRows<ParentRecord>((from, to) =>
      supabase
        .from("Parents")
        .select("parent_id,user_id,first_name,last_name,phone,email,address,city,state,zip_code,balance,stripe_customer_id", { count: from === 0 ? "exact" : undefined })
        .order("parent_id", { ascending: true })
        .range(from, to)
    )
  } catch (error) {
    if (!isSchemaCompatibilityError(error)) {
      throw error
    }

    return fetchAllRows<ParentRecord>((from, to) =>
      supabase
        .from("Parents")
        .select("parent_id,user_id,first_name,last_name,phone,email,balance", { count: from === 0 ? "exact" : undefined })
        .order("parent_id", { ascending: true })
        .range(from, to)
    )
  }
}

export async function fetchAthletes() {
  const supabase = createAdminClient()

  try {
    return await fetchAllRows<AthleteRecord>((from, to) =>
      supabase
        .from("Athletes")
        .select("athlete_id,user_id,parent_id,first_name,last_name,dob,phone,shirt_size,Parents(parent_id,first_name,last_name,phone,email)", { count: from === 0 ? "exact" : undefined })
        .order("athlete_id", { ascending: true })
        .range(from, to)
    )
  } catch (error) {
    if (!isSchemaCompatibilityError(error)) {
      throw error
    }

    return fetchAllRows<AthleteRecord>((from, to) =>
      supabase
        .from("Athletes")
        .select("athlete_id,user_id,parent_id,first_name,last_name", { count: from === 0 ? "exact" : undefined })
        .order("athlete_id", { ascending: true })
        .range(from, to)
    )
  }
}

export async function fetchClasses() {
  const supabase = createAdminClient()

  try {
    return await fetchAllRows<ClassRecord>((from, to) =>
      supabase
        .from("Classes")
        .select("class_id,class_name,class_description,type,program_type,billing_day,stripe_price_id,created_at", { count: from === 0 ? "exact" : undefined })
        .order("class_id", { ascending: true })
        .range(from, to)
    )
  } catch (error) {
    if (!isSchemaCompatibilityError(error)) {
      throw error
    }

    return fetchAllRows<ClassRecord>((from, to) =>
      supabase
        .from("Classes")
        .select("class_id,class_name,type,created_at", { count: from === 0 ? "exact" : undefined })
        .order("class_id", { ascending: true })
        .range(from, to)
    )
  }
}

export async function fetchCheerTeams() {
  const supabase = createAdminClient()

  try {
    return await fetchAllRows<CheerTeamRecord>((from, to) =>
      supabase
        .from("CheerTeams")
        .select("team_id,team_name,type,description,program_type,billing_day,tuition_price_id,fee_price_id,created_at", { count: from === 0 ? "exact" : undefined })
        .order("team_id", { ascending: true })
        .range(from, to)
    )
  } catch (error) {
    if (!isSchemaCompatibilityError(error)) {
      throw error
    }

    return fetchAllRows<CheerTeamRecord>((from, to) =>
      supabase
        .from("CheerTeams")
        .select("team_id,team_name,type,description,created_at", { count: from === 0 ? "exact" : undefined })
        .order("team_id", { ascending: true })
        .range(from, to)
    )
  }
}

export async function fetchClassScheduleRows() {
  const supabase = createAdminClient()
  const read = (columns: string) =>
    fetchAllRows<ClassScheduleRow>((from, to) =>
      supabase
        .from("ClassSchedules")
        .select(columns, { count: from === 0 ? "exact" : undefined })
        .is("archived_at", null)
        .order("day_of_week", { ascending: true })
        .order("start_time", { ascending: true })
        .order("schedule_id", { ascending: true })
        .range(from, to)
    )
  const columns = "schedule_id,class_id,season_id,day_of_week,start_time,end_time,is_active,created_at"

  try {
    return await read(`${columns},capacity`)
  } catch (error) {
    // Before the capacity migration, schedules have no limit.
    if (!isSchemaCompatibilityError(error)) throw error
    return read(columns)
  }
}

export async function fetchScheduleSeasons() {
  const supabase = createAdminClient()
  return fetchAllRows<ScheduleSeasonRow>((from, to) =>
      supabase
        .from("ScheduleSeasons")
        .select("season_id,season,is_active", { count: from === 0 ? "exact" : undefined })
        .order("season_id", { ascending: true })
        .range(from, to)
    )
}

export async function fetchCheerScheduleRows() {
  const supabase = createAdminClient()

  try {
    return await fetchAllRows<CheerScheduleRow>((from, to) =>
      supabase
        .from("CheerSchedules")
        .select("schedule_id,team_id,day_of_week,start_time,end_time,is_active,created_at,archived_at", { count: from === 0 ? "exact" : undefined })
        .is("archived_at", null)
        .order("day_of_week", { ascending: true })
        .order("start_time", { ascending: true })
        .order("schedule_id", { ascending: true })
        .range(from, to)
    )
  } catch (error) {
    if (!isSchemaCompatibilityError(error)) {
      throw error
    }

    return fetchAllRows<CheerScheduleRow>((from, to) =>
      supabase
        .from("CheerSchedules")
        .select("schedule_id,team_id,day_of_week,start_time,end_time", { count: from === 0 ? "exact" : undefined })
        .order("day_of_week", { ascending: true })
        .order("start_time", { ascending: true })
        .order("schedule_id", { ascending: true })
        .range(from, to)
    )
  }
}

export async function fetchClassSessionRows(dateRange?: ReturnType<typeof getCalendarDateRange>) {
  const supabase = createAdminClient()
  return fetchAllRows<ClassSessionRow>((from, to) => {
    let query = supabase
      .from("ClassSessions")
      .select("session_id,class_id,schedule_id,date,starts_at,ends_at,status,type", { count: from === 0 ? "exact" : undefined })

    if (dateRange) {
      query = query.gte("date", dateRange.startsOn).lte("date", dateRange.endsOn)
    }

    return query
      .order("date", { ascending: false })
      .order("starts_at", { ascending: true })
      .order("session_id", { ascending: true })
      .range(from, to)
  })
}

export async function fetchCheerSessionRows(dateRange?: ReturnType<typeof getCalendarDateRange>) {
  const supabase = createAdminClient()
  return fetchAllRows<CheerSessionRow>((from, to) => {
    let query = supabase
      .from("CheerSessions")
      .select("session_id,team_id,schedule_id,date,starts_at,ends_at,status,type", { count: from === 0 ? "exact" : undefined })

    if (dateRange) {
      query = query.gte("date", dateRange.startsOn).lte("date", dateRange.endsOn)
    }

    return query
      .order("date", { ascending: false })
      .order("starts_at", { ascending: true })
      .order("session_id", { ascending: true })
      .range(from, to)
  })
}

export async function getDeadPeriods(): Promise<DeadPeriodRecord[]> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("DeadPeriods")
    .select("period_id,starts_at,ends_at")
    .order("starts_at", { ascending: false })

  if (error) {
    throw new Error(error.message)
  }

  return ((data ?? []) as DeadPeriodRow[]).map((row) => ({
    periodId: String(row.period_id),
    startsAt: row.starts_at ?? null,
    endsAt: row.ends_at ?? null,
  }))
}

export function isMissingAttendanceTableError(error: { code?: string; message?: string }) {
  return ["42P01", "42703", "PGRST205", "PGRST204"].includes(error.code ?? "")
}

export async function fetchClassSessionAttendanceRows(
  enrollmentIds?: string[],
  { sessionIds }: { sessionIds?: string[] } = {}
) {
  if ((enrollmentIds && !enrollmentIds.length) || (sessionIds && !sessionIds.length)) {
    return [] as ClassSessionAttendanceRow[]
  }

  const supabase = createAdminClient()

  try {
    return await fetchAllRows<ClassSessionAttendanceRow>((from, to) => {
      let query = supabase
        .from("ClassSessionAttendance")
        .select("attendance_id,session_id,enrollment_id,athlete_id,is_makeup,attendance_status,notes,reviewed_at,reviewed_by", { count: from === 0 ? "exact" : undefined })

      if (enrollmentIds) {
        query = query.in("enrollment_id", enrollmentIds)
      }

      if (sessionIds) {
        query = query.in("session_id", sessionIds)
      }

      return query
        .order("reviewed_at", { ascending: false })
        .order("attendance_id", { ascending: true })
        .range(from, to)
    })
  } catch (error) {
    if (error instanceof Error && isMissingAttendanceTableError(error)) {
      return [] as ClassSessionAttendanceRow[]
    }

    throw error
  }
}
