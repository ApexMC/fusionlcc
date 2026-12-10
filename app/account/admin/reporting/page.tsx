import { Suspense } from "react"

import {
  AccountDashboardFrame,
  AccountSectionHeader,
} from "@/components/account/dashboard_navigation"
import { AdminReporting } from "@/components/account/admin/admin_reporting"
import { getAdminReportingData } from "@/lib/account/data"
import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { FailedPaymentsSection } from "./failed_payments_section"
import { RevenueSection } from "./revenue_section"

export default async function AdminReportingPage() {
  await requireAdminOwnerAccountSession()

  const reportingData = await getAdminReportingData()
  const route = adminDashboardRoutes.reporting

  return (
    <AccountDashboardFrame className="max-w-[90rem]">
      <AccountSectionHeader
        title={route.title}
        description={route.description}
        icon={route.icon}
        backLabel="Dashboard"
      />
      {/* Stripe is slower than the database; stream revenue in. */}
      <Suspense
        fallback={
          <p id="revenue" className="w-full rounded-lg border bg-white p-4 text-sm text-muted-foreground dark:bg-black">
            Loading revenue from Stripe…
          </p>
        }
      >
        <RevenueSection />
      </Suspense>
      <Suspense
        fallback={
          <p id="failed-payments" className="w-full rounded-lg border bg-white p-4 text-sm text-muted-foreground dark:bg-black">
            Loading failed payments from Stripe…
          </p>
        }
      >
        <FailedPaymentsSection />
      </Suspense>
      <AdminReporting data={reportingData} />
    </AccountDashboardFrame>
  )
}
