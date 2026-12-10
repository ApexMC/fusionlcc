/**
 * What an authorized (non-primary) family account may do. Shared by server
 * checks and client UI, so this module must stay free of server-only imports.
 * - view: read only
 * - pay: view, pay invoices and checkouts, and manage payment methods
 * - full: everything the primary parent can do except manage authorized accounts
 * The primary parent is always "owner".
 */
export type FamilyAccessLevel = "view" | "pay" | "full"
export type FamilyAccess = FamilyAccessLevel | "owner"
export type FamilyPermission = "pay" | "manage"

export const familyAccessLevels: FamilyAccessLevel[] = ["view", "pay", "full"]

export const familyAccessLevelDetails: Record<FamilyAccessLevel, { label: string; description: string }> = {
  view: { label: "View only", description: "Sees athletes, schedule, enrollments, and billing. Cannot pay or make changes." },
  pay: { label: "View and pay", description: "Can also pay for enrollments, pay invoices, and manage saved cards." },
  full: { label: "Full access", description: "Can also request or cancel enrollments, sign contracts, report absences, and edit the family profile." },
}

export const familyPermissionMessages: Record<FamilyPermission, string> = {
  pay: "Your family access is view only. Ask the primary parent for payment access.",
  manage: "Your family access does not allow this change. Ask the primary parent to make it or to grant full access.",
}

export function normalizeFamilyAccessLevel(value: unknown): FamilyAccessLevel {
  return value === "view" || value === "pay" ? value : "full"
}

/** True when the signed-in family member may take this kind of action. */
export function hasFamilyPermission(
  session: { familyAccess: FamilyAccess } | null | undefined,
  permission: FamilyPermission
) {
  if (!session) return false
  if (session.familyAccess === "owner" || session.familyAccess === "full") return true
  return permission === "pay" && session.familyAccess === "pay"
}
