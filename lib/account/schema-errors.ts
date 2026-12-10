type ErrorLike = { code?: string | null; message?: string | null } | null | undefined

const missingTableCodes = new Set(["42P01", "PGRST205"])
const missingColumnCodes = new Set(["42703", "PGRST200", "PGRST204"])

/** A table this build expects has not been created yet (migration not applied). */
export function isMissingTableError(error: ErrorLike) {
  return Boolean(error?.code && missingTableCodes.has(error.code))
}

/** A column or relationship this build expects is missing (migration not applied). */
export function isMissingColumnError(error: ErrorLike) {
  return Boolean(error?.code && missingColumnCodes.has(error.code))
}

/** Either of the above: callers fall back to the behavior before the migration. */
export function isMissingSchemaError(error: ErrorLike) {
  return isMissingTableError(error) || isMissingColumnError(error)
}

export const dashboardMigrationNotice =
  "Apply migrations/20261209_dashboard_improvements.sql to enable this feature."
