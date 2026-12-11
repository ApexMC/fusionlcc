import "server-only"

import { fetchAllRows } from "@/lib/account/pagination"
import { currentClassEnrollmentStatuses } from "@/lib/account/payments"
import { getFailedPayments } from "@/lib/account/revenue"
import { createAdminClient } from "@/lib/supabase/admin"

/**
 * Who a staff message goes to:
 * - "active": every family with an approved or active class or cheer enrollment
 * - "class:<classId>" / "team:<teamId>": families enrolled in that program
 * - "past_due": families with a failed or overdue Stripe invoice, or a past-due subscription
 */
export type FamilyAudience = "active" | "past_due" | `class:${string}` | `team:${string}`

export type AudienceOption = { value: FamilyAudience; label: string; group: string }

const currentStatuses = ["approved", "active"]

type ParentRelation = { email?: string | null }
type AthleteRelation = { Parents?: ParentRelation | ParentRelation[] | null }
type EnrollmentEmailRow = { Athletes?: AthleteRelation | AthleteRelation[] | null }

function first<T>(value: T | T[] | null | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export function parseFamilyAudience(value: unknown): FamilyAudience | null {
  if (value === "active" || value === "past_due") return value
  if (typeof value === "string" && /^(class|team):[\w-]{1,64}$/.test(value)) {
    return value as FamilyAudience
  }
  return null
}

export async function getAudienceOptions(): Promise<AudienceOption[]> {
  const supabase = createAdminClient()
  const [{ data: classes }, { data: teams }] = await Promise.all([
    supabase.from("Classes").select("class_id,class_name").order("class_name"),
    supabase.from("CheerTeams").select("team_id,team_name").order("team_name"),
  ])

  return [
    { value: "active", label: "All families with a current enrollment", group: "Everyone" },
    { value: "past_due", label: "Families with a failed or past-due payment", group: "Billing" },
    ...((classes ?? []) as { class_id: string | number; class_name: string | null }[]).map((row) => ({
      value: `class:${row.class_id}` as FamilyAudience,
      label: row.class_name ?? `Class #${row.class_id}`,
      group: "Classes",
    })),
    ...((teams ?? []) as { team_id: string | number; team_name: string | null }[]).map((row) => ({
      value: `team:${row.team_id}` as FamilyAudience,
      label: row.team_name ?? `Cheer team #${row.team_id}`,
      group: "Cheer teams",
    })),
  ]
}

function collectEmails(rows: EnrollmentEmailRow[], emails: Map<string, string>) {
  for (const row of rows) {
    const email = first(first(row.Athletes)?.Parents)?.email?.trim()
    if (email) emails.set(email.toLowerCase(), email)
  }
}

async function readEnrollmentEmails(
  table: "Enrollments" | "CheerEnrollments",
  filter?: { column: string; value: string } | { column: "status" | "subscription_status"; values: string[] }
) {
  const supabase = createAdminClient()
  return fetchAllRows<EnrollmentEmailRow>((from, to) => {
    let query = supabase
      .from(table)
      .select("enrollment_id,Athletes(athlete_id,Parents(email))", { count: from === 0 ? "exact" : undefined })

    if (filter && "values" in filter) query = query.in(filter.column, filter.values)
    else {
      query = query.in("status", currentStatuses)
      if (filter) query = query.eq(filter.column, filter.value)
    }

    return query.order("enrollment_id").range(from, to)
  })
}

/**
 * Unique primary-parent email addresses for every family with a class
 * enrollment. Requests still waiting for approval do not count.
 */
export async function getClassFamilyEmails(): Promise<string[]> {
  const emails = new Map<string, string>()
  collectEmails(
    await readEnrollmentEmails("Enrollments", { column: "status", values: currentClassEnrollmentStatuses }),
    emails
  )
  return Array.from(emails.values())
}

/** Unique primary-parent email addresses for an audience. */
export async function resolveAudienceEmails(audience: FamilyAudience): Promise<string[]> {
  const emails = new Map<string, string>()

  if (audience === "active") {
    const [classRows, cheerRows] = await Promise.all([
      readEnrollmentEmails("Enrollments"),
      readEnrollmentEmails("CheerEnrollments"),
    ])
    collectEmails([...classRows, ...cheerRows], emails)
  } else if (audience === "past_due") {
    const pastDueStatuses = { column: "subscription_status" as const, values: ["past_due", "unpaid"] }
    const [classRows, cheerRows, invoices] = await Promise.all([
      readEnrollmentEmails("Enrollments", pastDueStatuses),
      readEnrollmentEmails("CheerEnrollments", pastDueStatuses),
      getFailedPayments().catch((error) => {
        console.error("Failed payments could not be loaded for a message audience", error)
        return []
      }),
    ])
    collectEmails([...classRows, ...cheerRows], emails)
    const customerIds = Array.from(new Set(invoices.map((invoice) => invoice.customerId).filter(Boolean)))
    if (customerIds.length) {
      const { data, error } = await createAdminClient()
        .from("Parents")
        .select("email")
        .in("stripe_customer_id", customerIds)
      if (error) throw new Error(error.message)
      for (const row of (data ?? []) as { email: string | null }[]) {
        const email = row.email?.trim()
        if (email) emails.set(email.toLowerCase(), email)
      }
    }
  } else {
    const [kind, id] = audience.split(":")
    const rows = kind === "class"
      ? await readEnrollmentEmails("Enrollments", { column: "class_id", value: id })
      : await readEnrollmentEmails("CheerEnrollments", { column: "team_id", value: id })
    collectEmails(rows, emails)
  }

  return Array.from(emails.values()).sort((a, b) => a.localeCompare(b))
}
