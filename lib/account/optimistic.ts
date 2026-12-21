/**
 * Optimistic UI for status changes: show the new value right away and put the
 * old one back only if the server refuses. `previous` is the override that
 * was in place before (undefined when the row showed its server value).
 */
export function withStatusOverride(
  overrides: Record<string, string>,
  id: string,
  value: string | undefined
) {
  const next = { ...overrides }
  if (value === undefined) delete next[id]
  else next[id] = value
  return next
}
