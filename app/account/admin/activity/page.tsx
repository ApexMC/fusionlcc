import Link from "next/link"

import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import { AccountDashboardFrame, AccountSectionHeader } from "@/components/account/dashboard_navigation"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { getActivityEntries, type ActivityEntityType } from "@/lib/account/activity-log"
import { fetchCoachProfiles } from "@/lib/account/data/time-clock"
import { organizationTimeZone } from "@/lib/date_keys"

const pageSize = 50

const entityFilters: { value: ActivityEntityType | "all"; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "enrollment", label: "Class enrollments" },
  { value: "cheer_enrollment", label: "Cheer enrollments" },
  { value: "cheer_contract", label: "Cheer contract" },
  { value: "parent", label: "Families" },
  { value: "billing", label: "Billing" },
  { value: "message", label: "Messages" },
  { value: "session", label: "Sessions" },
  { value: "attendance", label: "Attendance" },
  { value: "class_schedule", label: "Class schedules" },
  { value: "cheer_schedule", label: "Cheer schedules" },
  { value: "staff", label: "Staff" },
  { value: "time_clock", label: "Time clock" },
  { value: "announcement", label: "Announcements" },
  { value: "dead_period", label: "Dead weeks" },
  { value: "athlete", label: "Athletes" },
]

function formatWhen(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value))
}

function entityHref(entityType: string, entityId: string | null) {
  if (!entityId) return null
  if (entityType === "parent") return `/account/admin/customers/${encodeURIComponent(entityId)}`
  if (entityType === "cheer_contract") return `/account/admin/contract?version=${encodeURIComponent(entityId)}`
  if (entityType === "session" || entityType === "attendance") return `/account/admin/sessions?kind=class&session=${encodeURIComponent(entityId)}`
  return null
}

export default async function ActivityLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminOwnerAccountSession()
  const query = await searchParams
  const type = typeof query.type === "string" && entityFilters.some((filter) => filter.value === query.type) ? query.type : "all"
  const before = typeof query.before === "string" && !Number.isNaN(Date.parse(query.before)) ? query.before : null
  const { entries, available } = await getActivityEntries({
    limit: pageSize,
    before,
    entityType: type === "all" ? null : type,
  })
  const actors = await fetchCoachProfiles(entries.flatMap((entry) => (entry.actorUserId ? [entry.actorUserId] : [])))
  const route = adminDashboardRoutes.activity
  const nextBefore = entries.length === pageSize ? entries[entries.length - 1].createdAt : null
  const filterHref = (value: string) => (value === "all" ? "/account/admin/activity" : `/account/admin/activity?type=${value}`)

  return (
    <AccountDashboardFrame className="max-w-5xl">
      <AccountSectionHeader title={route.title} description={route.description} icon={route.icon} backLabel="Dashboard" />

      <nav aria-label="Filter activity" className="flex w-full flex-wrap gap-2">
        {entityFilters.map((filter) => (
          <Button key={filter.value} asChild size="sm" variant={filter.value === type ? "default" : "outline"}>
            <Link href={filterHref(filter.value)} aria-current={filter.value === type ? "page" : undefined}>
              {filter.label}
            </Link>
          </Button>
        ))}
      </nav>

      <Card className="w-full bg-white dark:bg-black">
        <CardContent>
          {!available ? (
            <p className="text-sm text-muted-foreground">
              The activity log table does not exist yet. Apply the dashboard migration to start recording staff actions.
            </p>
          ) : entries.length ? (
            <ol className="divide-y">
              {entries.map((entry) => {
                const href = entityHref(entry.entityType, entry.entityId)
                return (
                  <li key={entry.activityId} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm">
                        {href ? <Link href={href} className="hover:underline">{entry.summary}</Link> : entry.summary}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {entry.actorUserId ? actors.get(entry.actorUserId)?.coachName ?? "Staff" : "System"} · {formatWhen(entry.createdAt)}
                      </p>
                    </div>
                    <Badge variant="outline" className="shrink-0 font-mono text-[11px]">{entry.action}</Badge>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">No activity recorded{type === "all" ? "" : " for this filter"} yet.</p>
          )}
        </CardContent>
      </Card>

      {before || nextBefore ? (
        <div className="flex w-full justify-between">
          {before ? (
            <Button asChild variant="outline" size="sm">
              <Link href={filterHref(type)}>Newest</Link>
            </Button>
          ) : <span />}
          {nextBefore ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/account/admin/activity?${new URLSearchParams({ ...(type === "all" ? {} : { type }), before: nextBefore })}`}>
                Older
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </AccountDashboardFrame>
  )
}
