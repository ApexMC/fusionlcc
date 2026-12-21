import { AccountDashboardFrame } from "@/components/account/dashboard_navigation"
import { LoadingRegion } from "@/components/account/skeletons"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function CheckoutConfirmationLoading() {
  return (
    <AccountDashboardFrame className="max-w-2xl">
      <LoadingRegion label="Confirming your checkout…">
        <Card className="gap-6 py-8 sm:py-10">
          <CardHeader className="items-center gap-4 px-6 sm:px-10">
            <Skeleton className="mx-auto size-16 rounded-full" />
            <Skeleton className="mx-auto h-8 w-3/4" />
            <Skeleton className="mx-auto h-4 w-2/3" />
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3 px-6 sm:px-10">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-9 w-40 rounded-lg" />
          </CardContent>
        </Card>
      </LoadingRegion>
    </AccountDashboardFrame>
  )
}
