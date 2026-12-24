import "server-only"

import { hasRunningBilling } from "@/lib/account/enrollment-cancellation"
import { createAdminClient } from "@/lib/supabase/admin"

const programs = {
  class: {
    table: "Enrollments",
    programColumn: "class_id",
    noun: "class",
    subscriptionColumns: ["stripe_subscription_id"],
    // What a new row would start with.
    reset: {},
  },
  cheer: {
    table: "CheerEnrollments",
    programColumn: "team_id",
    noun: "cheer team",
    subscriptionColumns: ["tuition_subscription_id", "fee_subscription_id"],
    reset: { schedule_id: null, contract_signed: false },
  },
} as const

const closedStatuses = ["canceled", "denied"]

export type NewEnrollmentResult =
  | { ok: true; enrollmentId: string }
  | { ok: false; message: string }

/** The database already has a row for this athlete and class or team. */
export function isDuplicateEnrollmentError(error: { code?: string | null } | null | undefined) {
  return error?.code === "23505"
}

/**
 * Saves a new enrollment. The database allows one row per athlete and class or
 * team, so an athlete coming back to one they left reopens that closed row
 * with fresh billing. Check for an open enrollment before calling this.
 */
export async function saveNewEnrollment({
  kind,
  athleteId,
  programId,
  fields,
}: {
  kind: "class" | "cheer"
  athleteId: string
  /** The class or team. */
  programId: string
  fields: { parent_id: string | number | null; status: string; schedule_id?: string; payment_status?: string }
}): Promise<NewEnrollmentResult> {
  const { table, programColumn, noun, subscriptionColumns, reset } = programs[kind]
  const supabase = createAdminClient()
  const { data: closedData, error: closedError } = await supabase
    .from(table)
    .select(["enrollment_id", "stripe_customer_id", ...subscriptionColumns].join(","))
    .eq("athlete_id", athleteId)
    .eq(programColumn, programId)
    .in("status", closedStatuses)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (closedError) return { ok: false, message: closedError.message }

  const closed = closedData as Record<string, string | null> | null

  if (!closed) {
    const { data, error } = await supabase
      .from(table)
      .insert({ athlete_id: athleteId, [programColumn]: programId, ...fields })
      .select("enrollment_id")
      .single()

    if (error) {
      return {
        ok: false,
        message: isDuplicateEnrollmentError(error)
          ? `This athlete already has an enrollment for that ${noun}.`
          : error.message,
      }
    }

    return { ok: true, enrollmentId: String(data.enrollment_id) }
  }

  const enrollmentId = String(closed.enrollment_id)

  try {
    const stillBilled = await hasRunningBilling({
      kind,
      enrollmentId,
      billing: {
        customerId: closed.stripe_customer_id,
        subscriptionIds: subscriptionColumns.flatMap((column) => closed[column] ?? []),
      },
    })

    if (stillBilled) {
      return {
        ok: false,
        message: `This athlete's earlier enrollment for that ${noun} is still being billed. Our staff must end that billing before a new enrollment can start.`,
      }
    }
  } catch (error) {
    console.error("[saveNewEnrollment] Earlier billing could not be checked.", { kind, enrollmentId, error })
    return { ok: false, message: "Billing for an earlier enrollment could not be checked. Please try again." }
  }

  const { data: reopened, error: reopenError } = await supabase
    .from(table)
    .update({
      ...reset,
      ...Object.fromEntries(subscriptionColumns.map((column) => [column, null])),
      subscription_status: null,
      current_period_start: null,
      current_period_end: null,
      payment_status: null,
      selection_required: false,
      // Requests are reviewed oldest first, and attendance counts from here.
      created_at: new Date().toISOString(),
      ...(kind === "cheer" ? { enrolled_at: new Date().toISOString() } : {}),
      ...fields,
    })
    .eq("enrollment_id", enrollmentId)
    .in("status", closedStatuses)
    .select("enrollment_id")

  if (reopenError) return { ok: false, message: reopenError.message }

  return reopened?.length
    ? { ok: true, enrollmentId }
    : { ok: false, message: "This enrollment changed while saving. Refresh the page and try again." }
}
