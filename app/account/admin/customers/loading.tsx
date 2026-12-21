import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { CustomerListSkeleton } from "@/components/account/parents/customer_list_skeleton"

export default function CustomersLoading() {
  const route = adminDashboardRoutes.customers

  return (
    <AccountPageSkeleton title={route.title} description={route.description} icon={route.icon} className="max-w-[90rem]">
      <CustomerListSkeleton />
    </AccountPageSkeleton>
  )
}
