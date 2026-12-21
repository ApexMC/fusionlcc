import { CreditCard, NotebookPen, Users } from "lucide-react"

import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { ListRowsSkeleton } from "@/components/account/skeletons"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { FamilyBillingSkeleton } from "./family_skeletons"

function SectionCard({ title, icon: Icon, children }: { title: string; icon: typeof Users; children: React.ReactNode }) {
  return (
    <Card className="bg-white dark:bg-black">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Icon className="size-5" aria-hidden="true" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export default function FamilyLoading() {
  return (
    <AccountPageSkeleton
      description="Contacts, athletes, enrollments, billing, and notes for this family."
      icon={adminDashboardRoutes.customers.icon}
      backHref="/account/admin/customers"
      backLabel="Customers"
      label="Loading family…"
      className="max-w-6xl"
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <SectionCard title="Contacts" icon={Users}>
          <div className="space-y-3">
            <Skeleton className="h-4 w-40" />
            {["w-48", "w-32", "w-56"].map((width) => (
              <div key={width} className="flex items-center gap-2">
                <Skeleton className="size-4 rounded-full" />
                <Skeleton className={`h-4 ${width}`} />
              </div>
            ))}
          </div>
        </SectionCard>
        <SectionCard title="Athletes & enrollments" icon={Users}>
          <div className="grid gap-3 md:grid-cols-2">
            {Array.from({ length: 2 }, (_, index) => (
              <div key={index} className="space-y-2 rounded-lg border p-3">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
      <SectionCard title="Billing" icon={CreditCard}>
        <FamilyBillingSkeleton />
      </SectionCard>
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Staff notes" icon={NotebookPen}>
          <Skeleton className="h-20 w-full rounded-lg" />
        </SectionCard>
        <SectionCard title="Recent activity" icon={NotebookPen}>
          <ListRowsSkeleton rows={3} />
        </SectionCard>
      </div>
    </AccountPageSkeleton>
  )
}
