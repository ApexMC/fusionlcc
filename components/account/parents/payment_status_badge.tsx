import { Badge } from "@/components/ui/badge"
import {
  enrollmentPaymentStatusDetails,
  type ParentPaymentStatus,
} from "@/lib/account/parent-enrollments"

export const paymentStatusVariants = {
  payment_failed: "destructive",
  ready_to_pay: "warning",
  not_started: "warning",
  pending: "outline",
  paid: "success",
  payment_not_required: "purple",
  no_enrollments: "outline",
} as const satisfies Record<ParentPaymentStatus, string>

export const paymentStatusDotClasses: Record<ParentPaymentStatus, string> = {
  payment_failed: "bg-destructive",
  ready_to_pay: "bg-amber-500",
  not_started: "bg-amber-500",
  pending: "bg-muted-foreground/50",
  paid: "bg-emerald-500",
  payment_not_required: "bg-purple-500",
  no_enrollments: "bg-muted-foreground/30",
}

export function PaymentStatusBadge({
  status,
  className,
}: {
  status: ParentPaymentStatus
  className?: string
}) {
  const details = enrollmentPaymentStatusDetails[status]

  return (
    <Badge variant={paymentStatusVariants[status]} title={details.description} className={className}>
      {details.label}
    </Badge>
  )
}
