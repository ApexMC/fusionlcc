"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowUpRight, Mail } from "lucide-react"

import { sendPaymentReminder } from "@/app/actions/payment-reminders"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/toast"
import type { Parent } from "./columns"

/** Links to the family page and, for failed payments, a reminder email. */
export function FamilyQuickActions({ parent }: { parent: Parent }) {
  const [sending, setSending] = React.useState(false)
  const { toast } = useToast()
  const parentId = String(parent.parent_id)
  const canRemind =
    Boolean(parent.email && parent.stripe_customer_id) &&
    (parent.payment?.enrollments ?? []).some((enrollment) => enrollment.paymentStatus === "payment_failed")

  async function remind() {
    setSending(true)
    try {
      const result = await sendPaymentReminder(parentId)
      toast({
        title: result.ok ? "Reminder sent" : "Reminder not sent",
        description: result.message,
        variant: result.ok ? "success" : "error",
      })
    } catch (error) {
      toast({
        title: "Reminder not sent",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild size="sm" variant="outline">
        <Link href={`/account/admin/customers/${encodeURIComponent(parentId)}`}>
          <ArrowUpRight />
          Open family page
        </Link>
      </Button>
      {canRemind ? (
        <Button type="button" size="sm" disabled={sending} onClick={() => void remind()}>
          <Mail />
          {sending ? "Sending" : "Email payment reminder"}
        </Button>
      ) : null}
    </div>
  )
}
