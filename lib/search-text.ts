function normalizeSearchText(value: string) {
  return value.trim().toLowerCase().replace(/_/g, " ")
}

/** Every whitespace-separated term must appear somewhere in the row's text. */
export function matchesSearchQuery(searchText: string, query: string) {
  const text = normalizeSearchText(searchText)
  return normalizeSearchText(query).split(/\s+/).every((term) => text.includes(term))
}
