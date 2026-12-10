"use client"

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

export function replaceAt<T>(list: T[], index: number, value: T) {
  return list.map((item, position) => (position === index ? value : item))
}

export function removeAt<T>(list: T[], index: number) {
  return list.filter((_, position) => position !== index)
}

export function moveItem<T>(list: T[], from: number, to: number) {
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/** A text box that grows with its content. */
export function GrowingTextarea({ className, ...props }: React.ComponentProps<"textarea">) {
  const length = typeof props.value === "string" ? props.value.length : 0
  return (
    <Textarea
      rows={Math.min(8, Math.max(1, Math.ceil(length / 70)))}
      className={cn("field-sizing-content min-h-9 resize-y", className)}
      {...props}
    />
  )
}

export function MoveRemoveButtons({
  label,
  index,
  count,
  onMove,
  onRemove,
  className,
}: {
  /** Names the item for screen readers, e.g. "bullet 2". */
  label: string
  index: number
  count: number
  onMove: (to: number) => void
  onRemove: () => void
  className?: string
}) {
  return (
    <div className={cn("flex shrink-0 items-center", className)}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${label} up`}
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      >
        <ArrowUp />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Move ${label} down`}
        disabled={index === count - 1}
        onClick={() => onMove(index + 1)}
      >
        <ArrowDown />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove ${label}`}
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={onRemove}
      >
        <Trash2 />
      </Button>
    </div>
  )
}

export function AddButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick}>
      <Plus />
      {children}
    </Button>
  )
}

/** An ordered list of plain text items, such as bullet points. */
export function TextItemsField({
  items,
  itemLabel,
  onChange,
}: {
  items: string[]
  /** Singular name, e.g. "bullet". */
  itemLabel: string
  onChange: (items: string[]) => void
}) {
  return (
    <div className="space-y-2">
      {items.map((item, index) => (
        <div key={index} className="flex items-start gap-1">
          <GrowingTextarea
            value={item}
            aria-label={`${itemLabel} ${index + 1}`}
            onChange={(event) => onChange(replaceAt(items, index, event.target.value))}
          />
          <MoveRemoveButtons
            label={`${itemLabel} ${index + 1}`}
            index={index}
            count={items.length}
            onMove={(to) => onChange(moveItem(items, index, to))}
            onRemove={() => onChange(removeAt(items, index))}
            className="pt-1"
          />
        </div>
      ))}
      <AddButton onClick={() => onChange([...items, ""])}>Add {itemLabel}</AddButton>
    </div>
  )
}
