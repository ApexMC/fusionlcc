import { AccountDashboardFrame, DashboardHeader } from "@/components/account/dashboard_navigation"
import { LoadingRegion, SectionCardSkeleton } from "@/components/account/skeletons"

export default function FamilyLoading() {
  return (
    <AccountDashboardFrame>
      <DashboardHeader
        title="Family"
        description="Your athletes, their enrollments, and who can use this account."
      />
      <LoadingRegion label="Loading your family…" className="flex flex-col gap-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {["Athletes", "Enrollments"].map((title) => (
            <div key={title} className="space-y-3">
              <div className="flex min-h-8 items-center">
                <h2 className="text-xl font-bold text-foreground">{title}</h2>
              </div>
              <SectionCardSkeleton lines={5} />
            </div>
          ))}
        </div>
        <SectionCardSkeleton title="Family profile & access" />
      </LoadingRegion>
    </AccountDashboardFrame>
  )
}
