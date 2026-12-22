import type { Metadata } from "next"

import { requireParentAccountSession } from "@/app/account/_lib/route-guards"
import { AccountDashboardFrame, DashboardHeader } from "@/components/account/dashboard_navigation"
import { ParentBillingAlerts } from "@/components/account/parent/attention_strip"
import { NextPaymentCard } from "@/components/account/parent/next_payment"
import { ParentBilling } from "@/components/account/parent_billing"
import { hasFamilyPermission } from "@/lib/account/auth"

export const metadata: Metadata = { title: "Billing" }

export default async function FamilyBillingPage() {
  const session = await requireParentAccountSession()

  return (
    <AccountDashboardFrame>
      <DashboardHeader
        title="Billing"
        description="Your family's payments, cards, invoices, and subscriptions."
      />
      <ParentBillingAlerts canPay={hasFamilyPermission(session, "pay")} />
      <NextPaymentCard />
      <ParentBilling />
    </AccountDashboardFrame>
  )
}
