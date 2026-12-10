import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { isMissingSchemaError } from "@/lib/account/schema-errors"

type Waitlisted = { enrollment_id: string | number; waitlisted_at: string; schedule_id?: string | number | null }

/**
 * Pending class requests waiting for a spot, keyed by enrollment id. Read
 * separately from the main enrollment select so a database without the
 * waitlist column still loads every enrollment.
 */
export async function fetchWaitlistedEnrollments(enrollmentIds?: string[]) {
  const waitlisted = new Map<string, string>()
  if (enrollmentIds && !enrollmentIds.length) return waitlisted

  let query = createAdminClient()
    .from("Enrollments")
    .select("enrollment_id,waitlisted_at")
    .not("waitlisted_at", "is", null)
    .eq("status", "pending")
    .order("waitlisted_at", { ascending: true })
    .limit(1000)

  if (enrollmentIds) query = query.in("enrollment_id", enrollmentIds.slice(0, 500))

  const { data, error } = await query

  if (error) {
    if (isMissingSchemaError(error)) return waitlisted
    throw new Error(error.message)
  }

  for (const row of (data ?? []) as Waitlisted[]) {
    waitlisted.set(String(row.enrollment_id), row.waitlisted_at)
  }

  return waitlisted
}

export function applyWaitlist<T extends { enrollmentId: string; waitlistedAt?: string | null }>(
  enrollments: T[],
  waitlisted: Map<string, string>
): T[] {
  if (!waitlisted.size) return enrollments
  return enrollments.map((enrollment) => {
    const waitlistedAt = waitlisted.get(enrollment.enrollmentId)
    return waitlistedAt ? { ...enrollment, waitlistedAt } : enrollment
  })
}
