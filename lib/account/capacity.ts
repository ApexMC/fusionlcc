import "server-only"

import { isMissingSchemaError } from "@/lib/account/schema-errors"
import { createAdminClient } from "@/lib/supabase/admin"

export type ScheduleCapacity = {
  capacity: number | null
  enrolled: number
  full: boolean
}

/** Enrolled (approved or active) athletes against a class schedule's limit. */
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

  const { count, error: countError } = await supabase
    .from("Enrollments")
    .select("enrollment_id", { count: "exact", head: true })
    .eq("schedule_id", scheduleId)
    .in("status", ["approved", "active"])

  if (countError) throw new Error(countError.message)

  const enrolled = count ?? 0
  return { capacity, enrolled, full: enrolled >= capacity }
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
