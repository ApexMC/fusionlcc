import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import {
  FailedPaymentsSkeleton,
  ReportingAnalyticsSkeleton,
  RevenueSectionSkeleton,
} from "./reporting_skeletons"

export default function ReportingLoading() {
  const route = adminDashboardRoutes.reporting

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-[90rem]">
      <RevenueSectionSkeleton />
      <FailedPaymentsSkeleton />
      <ReportingAnalyticsSkeleton />
    </AccountPageSkeleton>
  )
}
