import { CreditCard } from "lucide-react"

import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { TableCardSkeleton } from "@/components/account/skeletons"
import { UnlinkedSubscriptionsSkeleton } from "./unlinked_subscriptions_section"

export default function BillingLoading() {
  return (
    <AccountPageSkeleton
      title="Billing"
      description="Maintain billing settings, Stripe prices, and billing days by class and cheer team."
      icon={CreditCard}
      className="max-w-[90rem]"
    >
      <UnlinkedSubscriptionsSkeleton />
      <TableCardSkeleton
        title="Program Billing"
        action
        tableFrom="xl"
        toolbar={false}
        columns={[
          "Class",
          "Type",
          "Description",
          "Bill Day",
          "Stripe Price",
          { label: "Status", shape: "badge" },
          { align: "right", shape: "control" },
        ]}
      />
      <TableCardSkeleton
        title="Cheer Billing"
        action
        tableFrom="xl"
        toolbar={false}
        rows={4}
        columns={[
          "Team",
          "Type",
          "Description",
          "Bill Day",
          "Tuition Price",
          "Fee Price",
          { label: "Status", shape: "badge" },
          { align: "right", shape: "control" },
        ]}
      />
    </AccountPageSkeleton>
  )
}
