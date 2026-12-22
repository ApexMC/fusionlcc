import { AccountDashboardFrame, DashboardHeader } from "@/components/account/dashboard_navigation"
import { BillingSkeleton } from "@/components/account/parent_billing"
import { SectionCardSkeleton } from "@/components/account/skeletons"

export default function FamilyBillingLoading() {
  return (
    <AccountDashboardFrame>
      <DashboardHeader
        title="Billing"
        description="Your family's payments, cards, invoices, and subscriptions."
      />
      <SectionCardSkeleton title="Next payment" />
      <BillingSkeleton />
    </AccountDashboardFrame>
  )
}
