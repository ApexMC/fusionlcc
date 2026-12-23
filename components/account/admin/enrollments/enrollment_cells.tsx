import Link from "next/link"

import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import { PaymentStatusBadge } from "@/components/account/parents/payment_status_badge"
import { Badge } from "@/components/ui/badge"
import { formatPhoneNumber } from "@/functions/shared_functions"
import {
  formatEnrollmentRequestAge,
  formatEnrollmentRequestDate,
  formatEnrollmentRequestDateTime,
} from "@/lib/account/enrollment_presentation"

import type { EnrollmentRow } from "./enrollment_rows"

/** The enrollment's state, with "inactive" worded as what it means to staff. */
export function RowStatusBadge({ row }: { row: EnrollmentRow }) {
  return row.status === "inactive" ? (
    <Badge variant="destructive" title="Stripe reports an overdue payment. The athlete keeps their spot.">
      overdue
    </Badge>
  ) : (
    <EnrollmentStatusBadge status={row.status} />
  )
}

/** Things about an enrollment that hold it up or change what approving it does. */
export function RowFlags({ row }: { row: EnrollmentRow }) {
  return (
    <>
      {row.waitlisted ? (
        <Badge variant="warning" title="The class was full when this request was made">
          waitlisted
        </Badge>
      ) : null}
      {row.needsSchedule ? (
        <Badge variant="warning" title="The family still has to choose a time">
          no time chosen
        </Badge>
      ) : null}
    </>
  )
}

export function RowPayment({ row, showDate = false }: { row: EnrollmentRow; showDate?: boolean }) {
  if (!row.payment) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">—</span>
        <span className="sr-only">No payment expected</span>
      </span>
    )
  }

  return (
    <>
      {row.payment === "still_billing" ? (
        <Badge
          variant="destructive"
          title="This enrollment is closed, but its Stripe subscription has not ended. Cancel it in Stripe if billing should stop."
        >
          Still billing
        </Badge>
      ) : (
        <PaymentStatusBadge status={row.payment} />
      )}
      {showDate && row.billingDate ? (
        <div className="mt-1 text-xs text-muted-foreground">{row.billingDate}</div>
      ) : null}
    </>
  )
}

export function RowContract({ row }: { row: EnrollmentRow }) {
  if (!row.contract) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Not needed yet</span>
      </span>
    )
  }

  return row.contract === "signed" ? (
    <Badge variant="success">Signed</Badge>
  ) : (
    <Badge variant="warning" title="The family must sign the cheer contract before checkout.">
      Unsigned
    </Badge>
  )
}

export function RowAthlete({ row }: { row: EnrollmentRow }) {
  return (
    <>
      <div className="font-medium">{row.athleteName}</div>
      <div className="text-xs text-muted-foreground">#{row.enrollmentId}</div>
    </>
  )
}

export function RowParent({ row }: { row: EnrollmentRow }) {
  return (
    <>
      {row.parentId ? (
        <Link
          href={`/account/admin/customers/${encodeURIComponent(row.parentId)}`}
          className="underline-offset-4 hover:underline focus-visible:underline"
        >
          {row.parentName}
        </Link>
      ) : (
        <span>{row.parentName}</span>
      )}
      {row.parentPhone ? (
        <a
          href={`tel:${row.parentPhone}`}
          className="block w-fit text-xs text-muted-foreground underline-offset-4 hover:underline focus-visible:underline"
        >
          {formatPhoneNumber(row.parentPhone)}
        </a>
      ) : null}
    </>
  )
}

export function RowProgram({ row }: { row: EnrollmentRow }) {
  const details = [row.scheduleLabel, row.programType].filter(Boolean).join(" · ")

  return (
    <>
      <div>{row.programName}</div>
      {details ? <div className="text-xs text-muted-foreground">{details}</div> : null}
    </>
  )
}

/** The date alone, or the exact time and how long ago with `today`. */
export function RowRequested({ row, today }: { row: EnrollmentRow; today?: string }) {
  const exact = formatEnrollmentRequestDateTime(row.createdAt)
  const age = today ? formatEnrollmentRequestAge(row.createdAt, today) : null

  return today ? (
    <>
      {age ? <div>{age}</div> : null}
      <div className={age ? "text-xs text-muted-foreground" : undefined}>{exact}</div>
    </>
  ) : (
    <time dateTime={row.createdAt ?? undefined} title={exact}>
      {formatEnrollmentRequestDate(row.createdAt)}
    </time>
  )
}
