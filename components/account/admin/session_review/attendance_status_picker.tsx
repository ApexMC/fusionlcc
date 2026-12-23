"use client"

import * as React from "react"

import { normalizeAttendanceStatus } from "@/lib/account/attendance"
import { cn } from "@/lib/utils"
import { attendanceOptions } from "./helpers"

type AttendanceOption = (typeof attendanceOptions)[number]["value"]

// Short enough to fit side by side; screen readers hear the full label.
const shortLabels: Record<AttendanceOption, string> = {
  present: "Present",
  late: "Late",
  excused: "Excused",
  absent: "Unexcused",
}

const checkedClassNames: Record<AttendanceOption, string> = {
  present:
    "has-checked:border-emerald-600 has-checked:bg-emerald-600 has-checked:text-white dark:has-checked:border-emerald-500 dark:has-checked:bg-emerald-700",
  late: "has-checked:border-amber-500 has-checked:bg-amber-400 has-checked:text-amber-950",
  excused:
    "has-checked:border-sky-600 has-checked:bg-sky-600 has-checked:text-white dark:has-checked:border-sky-500 dark:has-checked:bg-sky-700",
  absent:
    "has-checked:border-red-600 has-checked:bg-red-600 has-checked:text-white dark:has-checked:border-red-500 dark:has-checked:bg-red-700",
}

const order: AttendanceOption[] = ["present", "late", "excused", "absent"]
const options = order.map((value) => attendanceOptions.find((option) => option.value === value)!)

/** Marks one athlete with a single tap. */
export function AttendanceStatusPicker({
  athleteName,
  value,
  disabled,
  onChange,
}: {
  athleteName: string
  value: string
  disabled?: boolean
  onChange: (value: AttendanceOption) => void
}) {
  // The same session can be on the page twice (phone and wide layouts), and
  // radios that share a name would clear each other.
  const name = React.useId()
  const selected = normalizeAttendanceStatus(value)

  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-50">
      <legend className="sr-only">Attendance for {athleteName}</legend>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-[repeat(4,minmax(5.5rem,1fr))]">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "relative flex h-9 cursor-pointer items-center justify-center rounded-lg border border-input bg-background px-2 text-sm font-medium transition-colors select-none hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed pointer-coarse:h-11",
              checkedClassNames[option.value]
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={selected === option.value}
              onChange={() => onChange(option.value)}
              aria-label={option.label}
              className="sr-only"
            />
            <span aria-hidden="true">{shortLabels[option.value]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
