import { Suspense } from "react"
import { CreditCard } from "lucide-react"

import { TodayPanel } from "@/app/account/_components/today_panel"
import { attendanceReviewLabel, countLabel } from "@/app/account/_lib/dashboard-format"
import {
  AccountDashboardFrame,
  DashboardHeader,
  DashboardLinkGrid,
  DashboardStatCard,
  DashboardStatGrid,
  type DashboardNavItem,
  type DashboardStat,
} from "@/components/account/dashboard_navigation"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import type { AccountSession } from "@/lib/account/auth"
import { formatBillingMoney } from "@/lib/account/customer-billing-types"
import { attendanceLookbackDays, getAdminHomeData, type AdminHomeData } from "@/lib/account/data/admin-home"
import { getFailedPayments, getRecurringRevenueEstimate } from "@/lib/account/revenue"
import { getDateKeyInTimeZone } from "@/lib/date_keys"

const adminDashboardSections = [
  adminDashboardRoutes.customers,
  adminDashboardRoutes.athletes,
  adminDashboardRoutes.staff,
  adminDashboardRoutes.enrollments,
  {
    title: "Billing",
    description: "Maintain billing setup, program type, and Stripe pricing.",
    href: "/account/admin/billing",
    icon: CreditCard,
  },
  adminDashboardRoutes.contract,
  adminDashboardRoutes.schedules,
  adminDashboardRoutes.sessions,
  adminDashboardRoutes.timeClock,
  adminDashboardRoutes.reporting,
  adminDashboardRoutes.announcements,
  adminDashboardRoutes.activity,
] satisfies DashboardNavItem[]

function getAdminDashboardLinks({ counts }: AdminHomeData): DashboardNavItem[] {
  return adminDashboardSections.map((section) => {
    switch (section.href) {
      case adminDashboardRoutes.customers.href:
        return { ...section, detail: countLabel(counts.parentAccounts, "parent account") }
      case adminDashboardRoutes.enrollments.href:
        return {
          ...section,
          badge: countLabel(counts.pendingRequests, "pending request"),
          tone: counts.pendingRequests ? "warning" : "success",
          detail: countLabel(counts.totalEnrollments, "enrollment"),
        }
      case "/account/admin/billing":
        return {
          ...section,
          badge: countLabel(counts.billingSetupGaps, "setup gap"),
          tone: counts.billingSetupGaps ? "warning" : "success",
        }
      case adminDashboardRoutes.contract.href:
        return {
          ...section,
          badge: countLabel(counts.unsignedContracts, "unsigned contract"),
          tone: counts.unsignedContracts ? "warning" : "success",
        }
      case adminDashboardRoutes.schedules.href:
        return {
          ...section,
          detail: `${counts.activeSchedules.toLocaleString()} active of ${counts.totalSchedules.toLocaleString()}`,
        }
      case adminDashboardRoutes.sessions.href:
        return {
          ...section,
          badge: counts.unfilledAttendanceSessions ? attendanceReviewLabel(counts.unfilledAttendanceSessions) : undefined,
          tone: counts.unfilledAttendanceSessions ? "warning" : undefined,
          detail: `Attendance checked for the last ${attendanceLookbackDays} days`,
        }
      case adminDashboardRoutes.timeClock.href:
        return {
          ...section,
          badge: countLabel(counts.pendingTimeEntries, "pending entry", "pending entries"),
          tone: counts.pendingTimeEntries ? "warning" : "success",
        }
      default:
        return section
    }
  })
}

function getAdminDashboardStats({ counts }: AdminHomeData): DashboardStat[] {
  return [
    {
      label: "Review queue",
      value: counts.pendingRequests.toLocaleString(),
      href: "/account/admin/enrollments",
      detail: counts.pendingRequests ? "Enrollment requests need a decision" : "No requests waiting",
      tone: counts.pendingRequests ? "warning" : "success",
    },
    {
      label: "Ready to bill",
      value: counts.readyToBill.toLocaleString(),
      href: counts.readyToBill ? "/account/admin/customers?payment=ready_to_pay" : "/account/admin/customers",
      detail: counts.readyToBill
        ? "Approved class or cheer enrollments awaiting checkout"
        : "No approved enrollments waiting on checkout",
      tone: counts.readyToBill ? "warning" : "success",
    },
  ]
}

async function FailedPaymentsStat() {
  let stat: DashboardStat

  try {
    const invoices = await getFailedPayments()
    const total = invoices.reduce((sum, invoice) => sum + invoice.amountRemaining, 0)
    const accounts = new Set(invoices.map((invoice) => invoice.customerId)).size
    stat = {
      label: "Failed payments",
      value: invoices.length.toLocaleString(),
      // The same Stripe invoices, listed with links to each family.
      href: "/account/admin/reporting#failed-payments",
      detail: invoices.length
        ? `${formatBillingMoney(total, invoices[0].currency)} owed on ${countLabel(accounts, "billing account")}`
        : "No failed or overdue invoices",
      tone: invoices.length ? "danger" : "success",
    }
  } catch (error) {
    console.error("Failed payments could not be loaded", error)
    stat = { label: "Failed payments", value: "Unavailable", detail: "Stripe could not be reached" }
  }

  return <DashboardStatCard stat={stat} />
}

async function RecurringRevenueStat() {
  let stat: DashboardStat

  try {
    const estimate = await getRecurringRevenueEstimate()
    const discounts = estimate.grossMonthlyCents - estimate.discountedMonthlyCents
    stat = {
      label: "Est. monthly recurring revenue",
      value: formatBillingMoney(estimate.netMonthlyCents, estimate.currency),
      href: "/account/admin/reporting#revenue",
      detail: [
        `Estimate from ${countLabel(estimate.subscriptionCount, "Stripe subscription")}`,
        discounts > 0 ? `after ${formatBillingMoney(discounts, estimate.currency)} in discounts` : null,
        "and fees",
      ].filter(Boolean).join(" "),
      tone: estimate.netMonthlyCents > 0 ? "success" : "default",
    }
  } catch (error) {
    console.error("Recurring revenue could not be estimated", error)
    stat = { label: "Est. monthly recurring revenue", value: "Unavailable", detail: "Stripe could not be reached" }
  }

  return <DashboardStatCard stat={stat} />
}

function LoadingStat({ label }: { label: string }) {
  return <DashboardStatCard stat={{ label, value: "…", detail: "Loading from Stripe" }} />
}

export async function AdminDashboard({ session }: { session: AccountSession }) {
  const todayDateKey = getDateKeyInTimeZone()
  const data = await getAdminHomeData(todayDateKey)

  return (
    <AccountDashboardFrame>
      <DashboardHeader
        eyebrow={session.isOwner ? "Owner" : "Admin"}
        title="Dashboard"
        description="Today at the gym, what needs a decision, and every workspace."
      />
      <DashboardStatGrid stats={getAdminDashboardStats(data)}>
        <Suspense fallback={<LoadingStat label="Failed payments" />}>
          <FailedPaymentsStat />
        </Suspense>
        <Suspense fallback={<LoadingStat label="Est. monthly recurring revenue" />}>
          <RecurringRevenueStat />
        </Suspense>
      </DashboardStatGrid>
      <TodayPanel today={data.today} todayDateKey={todayDateKey} now={data.generatedAt} />
      <div className="h-px w-full bg-border" />
      <DashboardLinkGrid items={getAdminDashboardLinks(data)} className="grid-cols-2 gap-3 sm:gap-4" />
    </AccountDashboardFrame>
  )
}
