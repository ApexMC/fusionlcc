import "server-only"

import { ENROLLED_STATUSES } from "@/lib/account/parent-enrollments"
import { isMissingSchemaError } from "@/lib/account/schema-errors"
import { createAdminClient } from "@/lib/supabase/admin"

export type ScheduleCapacity = {
  capacity: number | null
  enrolled: number
  full: boolean
}

/** Enrolled athletes, including overdue ones, against a class schedule's limit. */
export async function getScheduleCapacity(scheduleId: string): Promise<ScheduleCapacity> {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("ClassSchedules")
    .select("capacity")
    .eq("schedule_id", scheduleId)
    .maybeSingle<{ capacity: number | null }>()

  if (error) {
    // Before the capacity migration, schedules have no limit.
    if (isMissingSchemaError(error)) return { capacity: null, enrolled: 0, full: false }
    throw new Error(error.message)
  }

  const capacity = data?.capacity ?? null
  if (!capacity) return { capacity: null, enrolled: 0, full: false }

  const enrolled = await countEnrolled(scheduleId)
  return { capacity, enrolled, full: enrolled >= capacity }
}

async function countEnrolled(scheduleId: string) {
  const { count, error } = await createAdminClient()
    .from("Enrollments")
    .select("enrollment_id", { count: "exact", head: true })
    .eq("schedule_id", scheduleId)
    .in("status", ENROLLED_STATUSES)

  if (error) throw new Error(error.message)

  return count ?? 0
}

/** Which of these class schedules are full, by the same rule a request uses. */
export async function getFullScheduleIds(scheduleIds: string[]): Promise<Set<string>> {
  if (!scheduleIds.length) return new Set()

  const { data, error } = await createAdminClient()
    .from("ClassSchedules")
    .select("schedule_id,capacity")
    .in("schedule_id", scheduleIds)
    .gt("capacity", 0)

  if (error) {
    // Before the capacity migration, schedules have no limit.
    if (isMissingSchemaError(error)) return new Set()
    throw new Error(error.message)
  }

  const limited = (data ?? []) as Array<{ schedule_id: string | number; capacity: number }>
  const full = await Promise.all(
    limited.map(async (row) => {
      const scheduleId = String(row.schedule_id)
      return (await countEnrolled(scheduleId)) >= row.capacity ? [scheduleId] : []
    })
  )

  return new Set(full.flat())
}

/** Marks or clears a pending request's waitlist flag; a no-op before the migration. */
export async function setEnrollmentWaitlisted(enrollmentId: string, waitlisted: boolean) {
  const { error } = await createAdminClient()
    .from("Enrollments")
    .update({ waitlisted_at: waitlisted ? new Date().toISOString() : null })
    .eq("enrollment_id", enrollmentId)

  if (error && !isMissingSchemaError(error)) {
    console.error("Enrollment waitlist flag could not be updated.", error)
    return false
  }

  return !error
}
