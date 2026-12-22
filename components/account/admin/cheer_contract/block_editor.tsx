"use client"

import * as React from "react"
import { X } from "lucide-react"

import {
  AddButton,
  GrowingTextarea,
  MoveRemoveButtons,
  moveItem,
  removeAt,
  replaceAt,
  TextItemsField,
} from "@/components/account/admin/cheer_contract/editor_fields"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  contractLimits,
  type ContractBlock,
  type ContractBlockType,
  type ContractEntry,
} from "@/lib/cheer/contract-content"

export const blockLabels: Record<ContractBlockType, string> = {
  paragraph: "Text",
  heading: "Heading",
  list: "Bullet list",
  callout: "Highlight box",
  table: "Table",
  profiles: "People",
  details: "Details card",
  groups: "Side-by-side lists",
}

/** A new, empty block of each kind. */
export function createBlock(type: ContractBlockType): ContractBlock {
  const id = crypto.randomUUID()

  switch (type) {
    case "paragraph":
      return { id, type, text: "", bold: false }
    case "heading":
      return { id, type, text: "", large: false }
    case "list":
      return { id, type, items: [""] }
    case "callout":
      return { id, type, tone: "pink", title: "", text: "" }
    case "table":
      return { id, type, columns: ["Item", "Amount", "Due / Notes"], rows: [["", "", ""]], centered: false }
    case "profiles":
      return { id, type, entries: [{ label: "", text: "" }] }
    case "details":
      return { id, type, title: "", entries: [{ label: "", text: "" }] }
    case "groups":
      return { id, type, layout: "grid", groups: [{ title: "", items: [""] }] }
  }
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-muted-foreground pointer-coarse:min-h-11">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 rounded border-input accent-green-800"
      />
      {label}
    </label>
  )
}

function EntriesField({
  entries,
  itemLabel,
  labelPlaceholder,
  onChange,
}: {
  entries: ContractEntry[]
  itemLabel: string
  labelPlaceholder: string
  onChange: (entries: ContractEntry[]) => void
}) {
  return (
    <div className="space-y-3">
      {entries.map((entry, index) => (
        <div key={index} className="space-y-1.5 rounded-lg border bg-background p-2">
          <div className="flex items-center gap-1">
            <Input
              value={entry.label}
              maxLength={contractLimits.title}
              placeholder={labelPlaceholder}
              aria-label={`${itemLabel} ${index + 1} ${labelPlaceholder.toLowerCase()}`}
              onChange={(event) => onChange(replaceAt(entries, index, { ...entry, label: event.target.value }))}
            />
            <MoveRemoveButtons
              label={`${itemLabel} ${index + 1}`}
              index={index}
              count={entries.length}
              onMove={(to) => onChange(moveItem(entries, index, to))}
              onRemove={() => onChange(removeAt(entries, index))}
            />
          </div>
          <GrowingTextarea
            value={entry.text}
            placeholder="Description"
            aria-label={`${itemLabel} ${index + 1} description`}
            onChange={(event) => onChange(replaceAt(entries, index, { ...entry, text: event.target.value }))}
          />
        </div>
      ))}
      <AddButton onClick={() => onChange([...entries, { label: "", text: "" }])}>Add {itemLabel}</AddButton>
    </div>
  )
}

function TableField({
  block,
  onChange,
}: {
  block: Extract<ContractBlock, { type: "table" }>
  onChange: (block: ContractBlock) => void
}) {
  const { columns, rows } = block
  const gridTemplateColumns = `repeat(${columns.length}, minmax(9rem, 1fr)) 5.25rem`

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto pb-1">
        <div className="min-w-fit space-y-1.5">
          <div className="grid gap-1.5" style={{ gridTemplateColumns }}>
            {columns.map((column, index) => (
              <div key={index} className="relative">
                <Input
                  value={column}
                  maxLength={contractLimits.title}
                  aria-label={`Column ${index + 1} heading`}
                  placeholder="Column heading"
                  className="bg-muted pr-8 font-semibold"
                  onChange={(event) =>
                    onChange({ ...block, columns: replaceAt(columns, index, event.target.value) })
                  }
                />
                {columns.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="absolute top-1 right-1"
                    aria-label={`Remove column ${column || index + 1}`}
                    onClick={() =>
                      onChange({
                        ...block,
                        columns: removeAt(columns, index),
                        rows: rows.map((row) => removeAt(row, index)),
                      })
                    }
                  >
                    <X />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
          {rows.map((row, rowIndex) => (
            <div key={rowIndex} className="grid items-start gap-1.5" style={{ gridTemplateColumns }}>
              {row.map((cell, cellIndex) => (
                <GrowingTextarea
                  key={cellIndex}
                  value={cell}
                  rows={1}
                  aria-label={`Row ${rowIndex + 1}, ${columns[cellIndex] || `column ${cellIndex + 1}`}`}
                  onChange={(event) =>
                    onChange({
                      ...block,
                      rows: replaceAt(rows, rowIndex, replaceAt(row, cellIndex, event.target.value)),
                    })
                  }
                />
              ))}
              <MoveRemoveButtons
                label={`row ${rowIndex + 1}`}
                index={rowIndex}
                count={rows.length}
                onMove={(to) => onChange({ ...block, rows: moveItem(rows, rowIndex, to) })}
                onRemove={() => onChange({ ...block, rows: removeAt(rows, rowIndex) })}
                className="pt-1"
              />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AddButton onClick={() => onChange({ ...block, rows: [...rows, columns.map(() => "")] })}>Add row</AddButton>
        {columns.length < contractLimits.columns ? (
          <AddButton
            onClick={() =>
              onChange({ ...block, columns: [...columns, ""], rows: rows.map((row) => [...row, ""]) })
            }
          >
            Add column
          </AddButton>
        ) : null}
        <Checkbox
          label="Center the text"
          checked={block.centered}
          onChange={(centered) => onChange({ ...block, centered })}
        />
      </div>
    </div>
  )
}

/** The fields for one block, matched to how that block is displayed. */
export function BlockFields({
  block,
  onChange,
}: {
  block: ContractBlock
  onChange: (block: ContractBlock) => void
}) {
  switch (block.type) {
    case "paragraph":
      return (
        <div className="space-y-2">
          <GrowingTextarea
            value={block.text}
            aria-label="Text"
            onChange={(event) => onChange({ ...block, text: event.target.value })}
          />
          <Checkbox label="Bold" checked={block.bold} onChange={(bold) => onChange({ ...block, bold })} />
        </div>
      )
    case "heading":
      return (
        <div className="space-y-2">
          <Input
            value={block.text}
            maxLength={contractLimits.title}
            aria-label="Heading"
            onChange={(event) => onChange({ ...block, text: event.target.value })}
          />
          <Checkbox label="Larger" checked={block.large} onChange={(large) => onChange({ ...block, large })} />
        </div>
      )
    case "list":
      return (
        <TextItemsField
          items={block.items}
          itemLabel="bullet"
          onChange={(items) => onChange({ ...block, items })}
        />
      )
    case "callout":
      return (
        <div className="space-y-2">
          <Input
            value={block.title}
            maxLength={contractLimits.title}
            placeholder="Title"
            aria-label="Highlight title"
            onChange={(event) => onChange({ ...block, title: event.target.value })}
          />
          <GrowingTextarea
            value={block.text}
            placeholder="Text"
            aria-label="Highlight text"
            onChange={(event) => onChange({ ...block, text: event.target.value })}
          />
          <Checkbox
            label="Green instead of pink"
            checked={block.tone === "green"}
            onChange={(green) => onChange({ ...block, tone: green ? "green" : "pink" })}
          />
        </div>
      )
    case "table":
      return <TableField block={block} onChange={onChange} />
    case "profiles":
      return (
        <EntriesField
          entries={block.entries}
          itemLabel="person"
          labelPlaceholder="Name and role"
          onChange={(entries) => onChange({ ...block, entries })}
        />
      )
    case "details":
      return (
        <div className="space-y-2">
          <Input
            value={block.title}
            maxLength={contractLimits.title}
            placeholder="Card title"
            aria-label="Card title"
            onChange={(event) => onChange({ ...block, title: event.target.value })}
          />
          <EntriesField
            entries={block.entries}
            itemLabel="detail"
            labelPlaceholder="Label"
            onChange={(entries) => onChange({ ...block, entries })}
          />
        </div>
      )
    case "groups":
      return (
        <div className="space-y-3">
          {block.groups.map((group, index) => (
            <div key={index} className="space-y-2 rounded-lg border bg-background p-2">
              <div className="flex items-center gap-1">
                <Input
                  value={group.title}
                  maxLength={contractLimits.title}
                  placeholder="List title"
                  aria-label={`List ${index + 1} title`}
                  onChange={(event) =>
                    onChange({
                      ...block,
                      groups: replaceAt(block.groups, index, { ...group, title: event.target.value }),
                    })
                  }
                />
                <MoveRemoveButtons
                  label={`list ${index + 1}`}
                  index={index}
                  count={block.groups.length}
                  onMove={(to) => onChange({ ...block, groups: moveItem(block.groups, index, to) })}
                  onRemove={() => onChange({ ...block, groups: removeAt(block.groups, index) })}
                />
              </div>
              <TextItemsField
                items={group.items}
                itemLabel="item"
                onChange={(items) =>
                  onChange({ ...block, groups: replaceAt(block.groups, index, { ...group, items }) })
                }
              />
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <AddButton
              onClick={() => onChange({ ...block, groups: [...block.groups, { title: "", items: [""] }] })}
            >
              Add list
            </AddButton>
            <Checkbox
              label="Show as a table"
              checked={block.layout === "table"}
              onChange={(table) => onChange({ ...block, layout: table ? "table" : "grid" })}
            />
          </div>
        </div>
      )
  }
}
