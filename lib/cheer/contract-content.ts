/**
 * The cheer contract as structured content, so owners and admins can edit it
 * from the dashboard. Shared by the server, the parent dialog, and the editor.
 */

export type ContractEntry = { label: string; text: string }
export type ContractGroup = { title: string; items: string[] }

export type ContractBlock =
  | { id: string; type: "paragraph"; text: string; bold: boolean }
  | { id: string; type: "heading"; text: string; large: boolean }
  | { id: string; type: "list"; items: string[] }
  | { id: string; type: "callout"; tone: "pink" | "green"; title: string; text: string }
  | { id: string; type: "table"; columns: string[]; rows: string[][]; centered: boolean }
  /** Names with a description underneath, such as the staff list. */
  | { id: string; type: "profiles"; entries: ContractEntry[] }
  /** A titled card of "Label: text" lines, such as a team level. */
  | { id: string; type: "details"; title: string; entries: ContractEntry[] }
  /** Titled bullet lists shown side by side, such as dates by team. */
  | { id: string; type: "groups"; layout: "grid" | "table"; groups: ContractGroup[] }

export type ContractBlockType = ContractBlock["type"]

export type ContractSection = {
  id: string
  title: string
  blocks: ContractBlock[]
}

export type ContractContent = {
  /** Large heading under the logo, e.g. "Limitless Cheer Co." */
  title: string
  /** Line under the heading, e.g. "2026-2027 Season Contract" */
  subtitle: string
  sections: ContractSection[]
  /** Always shown last: the statement a parent or guardian agrees to. */
  acknowledgement: string
}

export const contractLimits = {
  sections: 40,
  blocks: 60,
  items: 100,
  columns: 6,
  title: 200,
  text: 5000,
  total: 200_000,
  changeSummary: 500,
} as const

class ContractFormatError extends Error {}

function record(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ContractFormatError("The contract is not in a format this page can read.")
  }
  return value as Record<string, unknown>
}

function text(value: unknown, limit: number) {
  if (typeof value !== "string") {
    throw new ContractFormatError("The contract is not in a format this page can read.")
  }
  const trimmed = value.trim()
  if (trimmed.length > limit) {
    throw new ContractFormatError(
      `Keep each text box under ${limit.toLocaleString()} characters. "${trimmed.slice(0, 40)}…" is too long.`
    )
  }
  return trimmed
}

function list<T>(value: unknown, limit: number, label: string, parse: (item: unknown) => T) {
  if (!Array.isArray(value)) {
    throw new ContractFormatError("The contract is not in a format this page can read.")
  }
  if (value.length > limit) {
    throw new ContractFormatError(`Use ${limit} ${label} or fewer.`)
  }
  return value.map(parse)
}

const title = (value: unknown) => text(value, contractLimits.title)
const body = (value: unknown) => text(value, contractLimits.text)
const items = (value: unknown) => list(value, contractLimits.items, "items in each list", body)
const entries = (value: unknown) =>
  list(value, contractLimits.items, "entries in each block", (entry): ContractEntry => {
    const source = record(entry)
    return { label: title(source.label), text: body(source.text) }
  })

function parseBlock(value: unknown): ContractBlock {
  const source = record(value)
  const id = title(source.id)

  switch (source.type) {
    case "paragraph":
      return { id, type: "paragraph", text: body(source.text), bold: source.bold === true }
    case "heading":
      return { id, type: "heading", text: title(source.text), large: source.large === true }
    case "list":
      return { id, type: "list", items: items(source.items) }
    case "callout":
      return {
        id,
        type: "callout",
        tone: source.tone === "green" ? "green" : "pink",
        title: title(source.title),
        text: body(source.text),
      }
    case "table": {
      const columns = list(source.columns, contractLimits.columns, "columns in each table", title)
      const rows = list(source.rows, contractLimits.items, "rows in each table", (row) => {
        const cells = list(row, contractLimits.columns, "columns in each table", body)
        return columns.map((_, index) => cells[index] ?? "")
      })
      return { id, type: "table", columns, rows, centered: source.centered === true }
    }
    case "profiles":
      return { id, type: "profiles", entries: entries(source.entries) }
    case "details":
      return { id, type: "details", title: title(source.title), entries: entries(source.entries) }
    case "groups":
      return {
        id,
        type: "groups",
        layout: source.layout === "table" ? "table" : "grid",
        groups: list(source.groups, contractLimits.items, "groups in each block", (group) => {
          const groupSource = record(group)
          return { title: title(groupSource.title), items: items(groupSource.items) }
        }),
      }
    default:
      throw new ContractFormatError("The contract has a block this page does not recognize.")
  }
}

/**
 * Rebuilds contract content from untrusted JSON, keeping only known fields.
 * Blank text is allowed so unfinished drafts can be saved; publishing also
 * requires `getContractIssues` to come back empty.
 */
export function parseContractContent(
  value: unknown
): { content: ContractContent; error: null } | { content: null; error: string } {
  try {
    const source = record(value)
    const content: ContractContent = {
      title: title(source.title),
      subtitle: title(source.subtitle),
      sections: list(source.sections, contractLimits.sections, "sections", (section) => {
        const sectionSource = record(section)
        return {
          id: title(sectionSource.id),
          title: title(sectionSource.title),
          blocks: list(sectionSource.blocks, contractLimits.blocks, "blocks in each section", parseBlock),
        }
      }),
      acknowledgement: body(source.acknowledgement),
    }

    if (JSON.stringify(content).length > contractLimits.total) {
      return { content: null, error: "The contract is too long to save. Shorten some sections." }
    }

    return { content, error: null }
  } catch (error) {
    if (error instanceof ContractFormatError) return { content: null, error: error.message }
    throw error
  }
}

const isBlank = (value: string) => !value.trim()

function getBlockIssue(block: ContractBlock): string | null {
  switch (block.type) {
    case "paragraph":
      return isBlank(block.text) ? "a text block is empty" : null
    case "heading":
      return isBlank(block.text) ? "a heading is empty" : null
    case "list":
      return !block.items.length || block.items.some(isBlank) ? "a bullet list has an empty item" : null
    case "callout":
      return isBlank(block.title) || isBlank(block.text) ? "a highlight box needs a title and text" : null
    case "table":
      if (!block.columns.length || block.columns.some(isBlank)) return "a table column needs a heading"
      return !block.rows.length || block.rows.some((row) => row.every(isBlank)) ? "a table has an empty row" : null
    case "profiles":
      return !block.entries.length || block.entries.some((entry) => isBlank(entry.label) || isBlank(entry.text))
        ? "a person needs a name and description"
        : null
    case "details":
      return isBlank(block.title) ||
        !block.entries.length ||
        block.entries.some((entry) => isBlank(entry.label) || isBlank(entry.text))
        ? "a details card has an empty field"
        : null
    case "groups":
      return !block.groups.length ||
        block.groups.some((group) => isBlank(group.title) || !group.items.length || group.items.some(isBlank))
        ? "a set of side-by-side lists has an empty field"
        : null
  }
}

/** What still has to be filled in before this content can be published. */
export function getContractIssues(content: ContractContent): string[] {
  const issues: string[] = []

  if (isBlank(content.title)) issues.push("Add the contract heading.")
  if (isBlank(content.subtitle)) issues.push("Add the season line under the heading.")
  if (!content.sections.length) issues.push("Add at least one section.")

  content.sections.forEach((section, index) => {
    const name = section.title.trim() || `Section ${index + 1}`
    if (isBlank(section.title)) issues.push(`${name}: add a section title.`)
    if (!section.blocks.length) issues.push(`${name}: add some content or remove the section.`)
    for (const issue of new Set(section.blocks.map(getBlockIssue))) {
      if (issue) issues.push(`${name}: ${issue}.`)
    }
  })

  if (isBlank(content.acknowledgement)) {
    issues.push("Add the acknowledgement that parents agree to when they sign.")
  }

  return issues
}

export function isSameContract(first: ContractContent, second: ContractContent) {
  return JSON.stringify(first) === JSON.stringify(second)
}
