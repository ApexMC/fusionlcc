"use client"

import { ColumnDef } from "@tanstack/react-table"
import { ArrowUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ParentActions } from "@/components/account/parents/parent_actions"
import {
  CustomerStatusBadge,
  LinkedFamilyLink,
  paymentStatusDotClasses,
} from "@/components/account/parents/payment_status_badge"
import {
  ENROLLMENT_PAYMENT_STATUSES,
  enrollmentPaymentStatusDetails,
  type LinkedFamily,
  type ParentAthleteSummary,
  type ParentPaymentStatus,
} from "@/lib/account/parent-enrollments"
import type { CustomerEnrollment } from "@/lib/account/customer-payments"
import { cn } from "@/lib/utils"

export type { ParentAthleteEnrollment, ParentAthleteSummary } from "@/lib/account/parent-enrollments"

export type CustomerPaymentSummary = {
  status: ParentPaymentStatus
  /** Current enrollments within the selected program filter. */
  enrollments: CustomerEnrollment[]
}

export type Parent = {
  parent_id: string | number;
  user_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  balance?: number | string | null;
  zip_code?: string | null;
  stripe_customer_id?: string | null;
  athletes?: ParentAthleteSummary[];
  payment?: CustomerPaymentSummary;
  /** Set when this person is an authorized account on another family. */
  linkedFamily?: LinkedFamily | null;
  [key: string]: unknown;
}

const paymentSeverity = (status: ParentPaymentStatus | undefined) => {
  const index = ENROLLMENT_PAYMENT_STATUSES.findIndex((candidate) => candidate === status)
  return index === -1 ? ENROLLMENT_PAYMENT_STATUSES.length : index
}

function SortableHeader({
  label,
  column,
}: {
  label: string
  column: { toggleSorting: (desc?: boolean) => void; getIsSorted: () => false | "asc" | "desc" }
}) {
  return (
    <Button
      variant="ghost"
      onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
    >
      {label}
      <ArrowUpDown className="ml-2 h-4 w-4" />
    </Button>
  )
}

function getPaymentCountsText(enrollments: CustomerEnrollment[]) {
  return ENROLLMENT_PAYMENT_STATUSES.flatMap((status) => {
    const count = enrollments.filter((enrollment) => enrollment.paymentStatus === status).length
    return count ? [`${count} ${enrollmentPaymentStatusDetails[status].label.toLowerCase()}`] : []
  }).join(" · ")
}

const visibleEnrollmentChips = 4

function EnrollmentChips({ enrollments }: { enrollments: CustomerEnrollment[] }) {
  if (!enrollments.length) {
    return <span className="text-xs text-muted-foreground">None</span>
  }

  // Unpaid enrollments first so they are never hidden behind "+N more".
  const sorted = [...enrollments].sort((a, b) => paymentSeverity(a.paymentStatus) - paymentSeverity(b.paymentStatus))
  const hidden = sorted.length - visibleEnrollmentChips

  return (
    <ul className="flex max-w-md flex-wrap gap-1">
      {sorted.slice(0, visibleEnrollmentChips).map((enrollment) => {
        const statusLabel = enrollmentPaymentStatusDetails[enrollment.paymentStatus].label

        return (
          <li
            key={enrollment.key}
            title={`${enrollment.athleteName} · ${enrollment.programName}: ${statusLabel}`}
            className="inline-flex max-w-72 items-center gap-1.5 rounded-md border bg-background px-1.5 py-0.5 text-xs"
          >
            <span
              aria-hidden="true"
              className={cn("size-1.5 shrink-0 rounded-full", paymentStatusDotClasses[enrollment.paymentStatus])}
            />
            <span className="truncate">
              {enrollment.athleteName.split(" ")[0]} · {enrollment.programName}
            </span>
            {/* Color alone does not say what is owed; paid is the quiet default. */}
            <span className={enrollment.paymentStatus === "paid" ? "sr-only" : "shrink-0 text-muted-foreground"}>
              <span className="sr-only">: </span>
              {statusLabel}
            </span>
          </li>
        )
      })}
      {hidden > 0 ? (
        <li className="px-1 py-0.5 text-xs text-muted-foreground">+{hidden} more</li>
      ) : null}
    </ul>
  )
}

function formatAddress(parent: Parent) {
  const cityLine = [parent.city, [parent.state, parent.zip_code].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ")
  return [parent.address, cityLine].filter(Boolean)
}

export const columns: ColumnDef<Parent>[] = [
  {
    id: "actions",
    cell: ({ row }) => {
      const parent = row.original

      return <ParentActions parent={parent} />
    },
  },
  {
    accessorKey: "last_name",
    header: ({ column }) => <SortableHeader label="Last Name" column={column} />,
  },
  {
    accessorKey: "first_name",
    header: ({ column }) => <SortableHeader label="First Name" column={column} />,
  },
  {
    id: "payment",
    accessorFn: (parent) => paymentSeverity(parent.payment?.status),
    header: ({ column }) => <SortableHeader label="Payment" column={column} />,
    cell: ({ row }) => {
      const { payment, linkedFamily } = row.original
      if (!payment) return null
      const counts = getPaymentCountsText(payment.enrollments)

      return (
        <div className="flex flex-col items-start gap-1">
          <CustomerStatusBadge status={payment.status} linkedFamily={linkedFamily} />
          {counts ? <span className="text-xs text-muted-foreground">{counts}</span> : null}
          {linkedFamily ? (
            <span className="text-xs text-muted-foreground">
              Family: <LinkedFamilyLink linkedFamily={linkedFamily} />
            </span>
          ) : null}
        </div>
      )
    },
  },
  {
    id: "enrollments",
    header: "Enrollments",
    cell: ({ row }) => <EnrollmentChips enrollments={row.original.payment?.enrollments ?? []} />,
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => row.original.email ? (
      <a className="underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center" href={`mailto:${row.original.email}`}>
        {row.original.email}
      </a>
    ) : null,
  },
  {
    accessorKey: "phone",
    header: "Phone",
    cell: ({ row }) => row.original.phone ? (
      <a className="whitespace-nowrap underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center" href={`tel:${row.original.phone.replace(/[^\d+]/g, "")}`}>
        {row.original.phone}
      </a>
    ) : null,
  },
  {
    accessorKey: "address",
    header: "Address",
    cell: ({ row }) => {
      const lines = formatAddress(row.original)
      return lines.length ? (
        <div className="text-xs leading-snug">
          {lines.map((line) => <div key={line}>{line}</div>)}
        </div>
      ) : null
    },
  },
]
