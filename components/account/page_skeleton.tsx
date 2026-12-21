import type { LucideIcon } from "lucide-react"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"

import {
  AccountDashboardFrame,
  AccountSectionHeader,
} from "@/components/account/dashboard_navigation"
import { LoadingRegion, StatGridSkeleton } from "@/components/account/skeletons"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * Route-level loading state for an account page. The header is real, because
 * the title, icon and back link are known before any data loads; `children`
 * are placeholders shaped like the page body. Leave `title` out when it comes
 * from the data (a family name, say) to show a placeholder in its place.
 */
export function AccountPageSkeleton({
  title,
  description,
  icon,
  backHref = "/account",
  backLabel = "Dashboard",
  label,
  actions,
  className,
  children,
}: {
  title?: string
  description: string
  icon: LucideIcon
  backHref?: string
  backLabel?: string
  /** What screen readers hear while this loads. Defaults to the title. */
  label?: string
  /** Header actions that do not depend on data, so the header does not shift. */
  actions?: ReactNode
  className?: string
  children: ReactNode
}) {
  const Icon = icon

  return (
    <AccountDashboardFrame className={className}>
      {title ? (
        <AccountSectionHeader
          title={title}
          description={description}
          icon={icon}
          backHref={backHref}
          backLabel={backLabel}
          actions={actions}
        />
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex h-9 items-center gap-2">
              <Icon className="size-6 text-zinc-900 dark:text-zinc-50" aria-hidden="true" />
              <Skeleton className="h-7 w-56" />
            </div>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
          </div>
          <Button asChild variant="outline">
            <Link href={backHref}>
              <ArrowLeft />
              {backLabel}
            </Link>
          </Button>
        </div>
      )}
      <LoadingRegion
        label={label ?? `Loading ${title ? title.toLowerCase() : "page"}…`}
        className="flex w-full flex-col gap-6"
      >
        {children}
      </LoadingRegion>
    </AccountDashboardFrame>
  )
}

/** The account home: header, stat tiles, a wide panel, then link cards. */
export function AccountDashboardSkeleton() {
  return (
    <AccountDashboardFrame>
      <LoadingRegion label="Loading your dashboard…" className="flex w-full flex-col gap-6">
        <div className="max-w-2xl space-y-3">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-9 w-48 sm:h-10" />
          <Skeleton className="h-4 w-full max-w-md" />
        </div>
        <StatGridSkeleton />
        <div className="space-y-4 rounded-xl border bg-white p-4 dark:bg-black">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-24" />
          </div>
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex items-center gap-3 rounded-lg border p-3">
              <Skeleton className="h-4 w-16 shrink-0" />
              <Skeleton className={index % 2 ? "h-4 w-2/5" : "h-4 w-1/2"} />
              <Skeleton className="ml-auto h-5 w-20 rounded-full" />
            </div>
          ))}
        </div>
        <div className="h-px w-full bg-border" />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="space-y-3 rounded-lg border bg-white p-4 dark:bg-black">
              <div className="flex items-start justify-between">
                <Skeleton className="size-9 rounded-lg" />
                <Skeleton className="size-4" />
              </div>
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          ))}
        </div>
      </LoadingRegion>
    </AccountDashboardFrame>
  )
}
