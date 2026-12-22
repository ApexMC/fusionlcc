import { Suspense } from "react"
import { BookOpen, CalendarDays } from "lucide-react"
import Link from "next/link"

import { countLabel } from "@/app/account/_lib/dashboard-format"
import {
  AccountDashboardFrame,
  DashboardHeader,
  DashboardStatCard,
  DashboardStatGrid,
  type DashboardStat,
} from "@/components/account/dashboard_navigation"
import { ParentAttentionStrip } from "@/components/account/parent/attention_strip"
import { FamilyAccessNote } from "@/components/account/parent/family_access_note"
import { LegacySectionRedirect } from "@/components/account/parent/legacy_section_redirect"
import { NextPaymentCard } from "@/components/account/parent/next_payment"
import { SessionList } from "@/components/classes/session_list"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { hasFamilyPermission, type AccountSession } from "@/lib/account/auth"
import {
  BillingError,
  getCustomerBalanceTotals,
  getCustomerBillingContext,
} from "@/lib/account/customer-billing"
import { formatBillingMoney, type BillingBalance } from "@/lib/account/customer-billing-types"
import { getParentDashboardData } from "@/lib/account/data"
import { buildEnrollmentAttentionItems, type AttentionItem } from "@/lib/account/parent-attention"
import type { ParentAthleteEnrollment } from "@/lib/account/types"
import { getUpcomingSchedule } from "@/lib/calendar"
import { getFamilyContract } from "@/lib/cheer/contracts"
import { getDateKeyInTimeZone } from "@/lib/date_keys"

const creditBalanceHref = "/account/billing#credit-balance"
const upcomingEntryCount = 4

const addAthleteItem: AttentionItem = {
  id: "add-athlete",
  tone: "info",
  title: "Add your first athlete",
  detail: "You need an athlete on your account before you can request a class or tryout.",
  href: "/account/family#athletes",
  actionLabel: "Add athlete",
}

function getParentEnrollments(athletes: ParentAthleteEnrollment[]) {
  return athletes.flatMap((athlete) => [...athlete.enrollments, ...athlete.cheerEnrollments])
}

function normalizeStatus(status: string | null | undefined) {
  return status?.trim().toLowerCase() ?? ""
}

type ParentEnrollmentSummary = {
  status: string
  subscriptionStatus: string | null
}

function getParentEnrollmentCounts(enrollments: ParentEnrollmentSummary[]) {
  return enrollments.reduce(
    (counts, enrollment) => {
      const enrollmentStatus = normalizeStatus(enrollment.status)
      const subscriptionStatus = normalizeStatus(enrollment.subscriptionStatus)

      // An overdue ("inactive") athlete is still enrolled.
      if (
        enrollmentStatus === "active" ||
        enrollmentStatus === "inactive" ||
        subscriptionStatus === "active" ||
        subscriptionStatus === "trialing"
      ) {
        counts.active += 1
      }

      if (enrollmentStatus === "approved") {
        counts.approved += 1
      }

      return counts
    },
    { active: 0, approved: 0 }
  )
}

function getParentDashboardStats({
  athleteCount,
  enrollments,
  weeklyEventCount,
}: {
  athleteCount: number
  enrollments: ParentEnrollmentSummary[]
  weeklyEventCount: number
}): DashboardStat[] {
  const counts = getParentEnrollmentCounts(enrollments)

  return [
    {
      label: "Athletes",
      value: athleteCount.toLocaleString(),
      href: "/account/family#athletes",
      detail: athleteCount ? countLabel(athleteCount, "athlete") : "Add an athlete to request classes",
      tone: athleteCount ? "default" : "warning",
    },
    {
      label: "Active enrollments",
      value: counts.active.toLocaleString(),
      href: "/account/family#enrollments",
      detail: counts.approved
        ? countLabel(counts.approved, "approved request")
        : countLabel(enrollments.length, "total enrollment"),
      tone: counts.active ? "success" : "default",
    },
    {
      label: "Schedule",
      value: weeklyEventCount.toLocaleString(),
      href: "/account/calendar",
      detail: `${countLabel(weeklyEventCount, "event")} this week`,
      tone: "default",
    },
  ]
}

// Uses the same Stripe balance as the Billing page.
// Stripe signs: a negative amount is available credit; positive is carried
// forward to the next invoice.
function getParentCreditStat(balances: BillingBalance[]): DashboardStat {
  const nonZeroBalances = balances.filter((balance) => balance.amount !== 0)

  if (!nonZeroBalances.length) {
    return {
      label: "Account credit",
      value: formatBillingMoney(0, balances[0]?.currency ?? "usd"),
      href: creditBalanceHref,
      detail: balances.length ? "No credit available" : "No billing account yet",
      tone: "default",
    }
  }

  if (nonZeroBalances.length > 1) {
    return {
      label: "Account balance",
      value: "See billing",
      href: creditBalanceHref,
      detail: "Balances in more than one currency",
      tone: "default",
    }
  }

  const [{ amount, currency }] = nonZeroBalances

  return amount < 0
    ? {
        label: "Account credit",
        value: formatBillingMoney(-amount, currency),
        href: creditBalanceHref,
        detail: "Applied automatically to your next invoice",
        tone: "success",
      }
    : {
        label: "Balance carried forward",
        value: formatBillingMoney(amount, currency),
        href: creditBalanceHref,
        detail: "Added to your next invoice",
        tone: "warning",
      }
}

async function ParentCreditStat() {
  let stat: DashboardStat

  try {
    // Shares the request's billing context and Stripe customer reads with the
    // attention strip, so the dashboard does not repeat them.
    const context = await getCustomerBillingContext()
    stat = getParentCreditStat(await getCustomerBalanceTotals(context))
  } catch (error) {
    if (!(error instanceof BillingError)) {
      console.error("Parent dashboard credit balance could not be loaded", error)
    }

    stat = {
      label: "Account credit",
      value: "Unavailable",
      href: creditBalanceHref,
      detail: "Your billing balance could not be loaded",
      tone: "default",
    }
  }

  return <DashboardStatCard stat={stat} />
}

export async function ParentDashboard({ session }: { session: AccountSession }) {
  const primaryUserId = session.primaryUserId ?? session.userId
  const todayDateKey = getDateKeyInTimeZone()
  const { athletes, calendar, weeklyEventCount } = await getParentDashboardData(primaryUserId, todayDateKey)
  const contract = await getFamilyContract(
    athletes.flatMap((athlete) => athlete.cheerEnrollments)
  ).catch((error) => {
    console.error("The cheer contract could not be loaded", error)
    return null
  })
  const attentionItems = buildEnrollmentAttentionItems(
    athletes,
    new Set(Object.keys(contract?.signatures ?? {}))
  )

  if (!athletes.length && hasFamilyPermission(session, "manage")) {
    attentionItems.push(addAthleteItem)
  }

  const upcoming = getUpcomingSchedule(
    calendar.sessions,
    calendar.deadPeriods,
    todayDateKey
  ).slice(0, upcomingEntryCount)

  return (
    <AccountDashboardFrame>
      <LegacySectionRedirect />
      <DashboardHeader
        title="Overview"
        description="What needs your attention, your next payment, and what's coming up."
        actions={
          <Button asChild variant="outline">
            <Link href="/classes">
              <BookOpen />
              Browse classes
            </Link>
          </Button>
        }
      />
      <FamilyAccessNote session={session} />

      <ParentAttentionStrip items={attentionItems} canPay={hasFamilyPermission(session, "pay")} />

      <DashboardStatGrid
        stats={getParentDashboardStats({
          athleteCount: athletes.length,
          enrollments: getParentEnrollments(athletes),
          weeklyEventCount,
        })}
      >
        {/* Stripe is slower than the database; stream this card in. */}
        <Suspense
          fallback={
            <DashboardStatCard
              stat={{
                label: "Account credit",
                value: "",
                href: creditBalanceHref,
                pending: true,
              }}
            />
          }
        >
          <ParentCreditStat />
        </Suspense>
      </DashboardStatGrid>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <NextPaymentCard showBillingLink />
        <Card className="rounded-lg bg-white dark:bg-black">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle className="text-lg">
              <h2 className="flex items-center gap-2">
                <CalendarDays className="size-4" aria-hidden="true" />
                Coming up
              </h2>
            </CardTitle>
            <Button asChild variant="outline">
              <Link href="/account/calendar">View schedule</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {upcoming.length ? (
              <SessionList entries={upcoming} todayDateKey={todayDateKey} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Nothing is scheduled yet. Sessions appear here once an enrollment is approved.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </AccountDashboardFrame>
  )
}
