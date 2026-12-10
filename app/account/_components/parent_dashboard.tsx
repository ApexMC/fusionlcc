import { Suspense } from "react"
import Link from "next/link"
import {
  BadgeCheck,
  BookOpen,
  CalendarDays,
  CreditCard,
  ListChecks,
  Mail,
  MapPin,
  Phone,
  Plus,
  Settings2,
} from "lucide-react"

import { countLabel } from "@/app/account/_lib/dashboard-format"
import AthleteCardList from "@/components/account/athletes/athlete_card"
import ManageAthleteCard from "@/components/account/athletes/manage_athlete"
import { AuthorizedAccounts } from "@/components/account/authorized_accounts"
import {
  AccountDashboardFrame,
  DashboardHeader,
  DashboardStatCard,
  DashboardStatGrid,
  type DashboardStat,
} from "@/components/account/dashboard_navigation"
import ManageAccountCard from "@/components/account/manage_account"
import { ParentAttentionStrip } from "@/components/account/parent/attention_strip"
import { ParentBilling } from "@/components/account/parent_billing"
import { ParentEnrollments } from "@/components/account/parent_enrollments"
import { ParentSchedule } from "@/components/account/parent_schedule"
import { SectionLink } from "@/components/navigation/section-link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatPhoneNumber } from "@/functions/shared_functions"
import { getFamilyAttendanceSummaries } from "@/lib/account/attendance-data"
import { getParentForUser, hasFamilyPermission, type AccountSession } from "@/lib/account/auth"
import { getAuthorizedAccounts } from "@/lib/account/authorized-accounts"
import {
  BillingError,
  getCustomerBalanceTotals,
  getCustomerBillingContext,
} from "@/lib/account/customer-billing"
import { formatBillingMoney, type BillingBalance } from "@/lib/account/customer-billing-types"
import { getParentDashboardData } from "@/lib/account/data"
import { buildEnrollmentAttentionItems } from "@/lib/account/parent-attention"
import { familyAccessLevelDetails } from "@/lib/account/family-access"
import type { ParentAthleteEnrollment, ParentRecord } from "@/lib/account/types"
import { getFamilyContract } from "@/lib/cheer/contracts"
import { getDateKeyInTimeZone } from "@/lib/date_keys"
import { createAdminClient } from "@/lib/supabase/admin"

const creditBalanceHref = "#credit-balance"

function formatParentName(parent: ParentRecord | null) {
  return [parent?.first_name, parent?.last_name].filter(Boolean).join(" ") || "Family profile"
}

function formatParentAddress(parent: ParentRecord | null) {
  const cityState = [parent?.city, parent?.state].filter(Boolean).join(", ")
  const secondLine = [cityState, parent?.zip_code].filter(Boolean).join(" ")

  return [parent?.address, secondLine].filter(Boolean).join(", ")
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

      if (
        enrollmentStatus === "active" ||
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
      href: "#athletes",
      detail: athleteCount ? countLabel(athleteCount, "athlete") : "Add an athlete to request classes",
      tone: athleteCount ? "default" : "warning",
    },
    {
      label: "Active enrollments",
      value: counts.active.toLocaleString(),
      href: "#enrollments",
      detail: counts.approved
        ? countLabel(counts.approved, "approved request")
        : countLabel(enrollments.length, "total enrollment"),
      tone: counts.active ? "success" : "default",
    },
    {
      label: "Personal schedule",
      value: weeklyEventCount.toLocaleString(),
      href: "#schedule",
      detail: `${countLabel(weeklyEventCount, "event")} this week`,
      tone: "default",
    },
  ]
}

// Uses the same Stripe balance as the Subscriptions & Payments section.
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

function ContactTile({
  icon: Icon,
  label,
  value,
  className,
}: {
  icon: typeof Phone
  label: string
  value: string
  className?: string
}) {
  return (
    <div className={`flex items-center gap-2 rounded-lg border bg-background p-3 ${className ?? ""}`}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="truncate text-sm font-medium">{value}</div>
      </div>
    </div>
  )
}

export async function ParentDashboard({
  session,
  checkoutCanceled,
}: {
  session: AccountSession
  checkoutCanceled: boolean
}) {
  const supabase = createAdminClient()
  const primaryUserId = session.primaryUserId ?? session.userId
  const isAuthorizedAccount = primaryUserId !== session.userId
  const canPay = hasFamilyPermission(session, "pay")
  const canManage = hasFamilyPermission(session, "manage")
  const todayDateKey = getDateKeyInTimeZone()
  const [parent, authorizedAccounts, athletesResult, parentEnrollmentData, attendance] = await Promise.all([
    getParentForUser(primaryUserId),
    getAuthorizedAccounts(),
    supabase
      .from("Athletes")
      .select("athlete_id, first_name, last_name, dob, phone, shirt_size, gender")
      .eq("user_id", primaryUserId)
      .order("last_name", { ascending: true })
      .order("first_name", { ascending: true }),
    getParentDashboardData(primaryUserId, todayDateKey),
    getFamilyAttendanceSummaries(primaryUserId).catch((error) => {
      console.error("Family attendance could not be loaded", error)
      return null
    }),
  ])
  const { data: athletes, error: athletesError } = athletesResult

  if (athletesError) {
    throw new Error(athletesError.message)
  }

  const athleteCards = (athletes ?? []).map((athlete) => ({
    ...athlete,
    athlete_id: Number(athlete.athlete_id),
  }))
  const parentEnrollments = getParentEnrollments(parentEnrollmentData.athletes)
  const parentAddress = formatParentAddress(parent)
  const contract = await getFamilyContract(
    parentEnrollmentData.athletes.flatMap((athlete) => athlete.cheerEnrollments)
  ).catch((error) => {
    console.error("The cheer contract could not be loaded", error)
    return null
  })
  const attentionItems = buildEnrollmentAttentionItems(
    parentEnrollmentData.athletes,
    new Set(Object.keys(contract?.signatures ?? {}))
  )

  return (
    <AccountDashboardFrame>
      <DashboardHeader
        eyebrow="Parent"
        title="Parent Dashboard"
        description="Start with what needs your attention, then check your athletes, schedule, and billing."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <SectionLink href="#schedule">
                <CalendarDays />
                My Calendar
              </SectionLink>
            </Button>
            <Button asChild variant="outline">
              <SectionLink href="#billing">
                <CreditCard />
                Billing
              </SectionLink>
            </Button>
            <Button asChild variant="outline">
              <Link href="/classes">
                <BookOpen />
                Browse classes
              </Link>
            </Button>
          </div>
        }
      />
      {checkoutCanceled ? (
        <p
          role="status"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200"
        >
          Checkout was canceled and no payment was made. You can pay for an
          approved enrollment at any time from the Enrollments section below.
        </p>
      ) : null}
      {isAuthorizedAccount ? (
        <p className="rounded-lg border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          You are signed in with{" "}
          <span className="font-medium text-foreground">
            {session.familyAccess === "owner" ? "full access" : familyAccessLevelDetails[session.familyAccess].label.toLowerCase()}
          </span>{" "}
          to this family account.
        </p>
      ) : null}

      <ParentAttentionStrip items={attentionItems} canPay={canPay} />

      <DashboardStatGrid
        stats={getParentDashboardStats({
          athleteCount: athleteCards.length,
          enrollments: parentEnrollments,
          weeklyEventCount: parentEnrollmentData.weeklyEventCount,
        })}
      >
        {/* Stripe is slower than the database; stream this card in. */}
        <Suspense
          fallback={
            <DashboardStatCard
              stat={{
                label: "Account credit",
                value: "…",
                href: creditBalanceHref,
                detail: "Loading your billing balance",
              }}
            />
          }
        >
          <ParentCreditStat />
        </Suspense>
      </DashboardStatGrid>

      <div className="grid min-w-0 grid-cols-1 items-start gap-6 md:grid-cols-2">
        <section id="athletes" className="min-w-0 scroll-mt-24 space-y-3" aria-label="Athletes">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="mb-2 text-2xl font-bold text-foreground">Athletes</h2>
              <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">
                <ListChecks className="size-4" />
                {countLabel(athleteCards.length, "record")}
              </div>
            </div>
            {canManage ? (
              <ManageAthleteCard
                icon={
                  <>
                    <Plus className="size-4" />
                    Add athlete
                  </>
                }
              />
            ) : null}
          </div>
          {athleteCards.length ? (
            <AthleteCardList athletes={athleteCards} attendance={attendance ?? undefined} canEdit={canManage} />
          ) : (
            <Card className="rounded-lg border-dashed bg-white dark:bg-black">
              <CardContent className="py-8 text-sm text-muted-foreground">
                Add an athlete before requesting a class.
              </CardContent>
            </Card>
          )}
        </section>

        <section id="enrollments" className="min-w-0 scroll-mt-24 space-y-3" aria-label="Enrollments">
          <div>
            <h2 className="mb-2 flex items-center gap-2 text-2xl font-bold text-foreground">
              <BadgeCheck className="size-5" />
              Enrollments
            </h2>
            <div className="flex w-fit items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">
              <ListChecks className="size-4" />
              {countLabel(parentEnrollments.length, "record")}
            </div>
          </div>
          <ParentEnrollments
            athletes={parentEnrollmentData.athletes}
            classOptions={parentEnrollmentData.classOptions}
            contract={contract}
            canPay={canPay}
            canManage={canManage}
          />
        </section>
      </div>

      <ParentSchedule
        {...parentEnrollmentData.calendar}
        todayDateKey={todayDateKey}
        canReportAbsences={canManage}
        canResetFeed={canManage}
      />

      <ParentBilling />

      <section id="family-profile" className="mt-8 w-full scroll-mt-24" aria-labelledby="family-profile-title">
        <Card className="w-full rounded-lg bg-white dark:bg-black">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle id="family-profile-title" className="flex items-center gap-2 text-xl font-semibold">
                <Settings2 className="size-5" aria-hidden="true" />
                Family profile &amp; access
              </CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Contact details for the primary account and who else can sign in to this family.
              </p>
            </div>
            {parent && canManage ? (
              <ManageAccountCard
                phone={parent.phone ?? undefined}
                address={parent.address ?? undefined}
                city={parent.city ?? undefined}
                state={parent.state ?? undefined}
                zip_code={parent.zip_code ?? undefined}
              />
            ) : null}
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground">Primary account owner</h3>
                <p className="mt-1 text-lg font-semibold">{formatParentName(parent)}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <ContactTile
                  icon={Phone}
                  label="Phone"
                  value={parent?.phone ? formatPhoneNumber(String(parent.phone)) : "Not provided"}
                />
                <ContactTile icon={Mail} label="Email" value={parent?.email ?? "Not provided"} />
                <ContactTile icon={MapPin} label="Address" value={parentAddress || "Not provided"} className="sm:col-span-2" />
              </div>
            </div>
            <AuthorizedAccounts accounts={authorizedAccounts} canManage={!isAuthorizedAccount} />
          </CardContent>
        </Card>
      </section>
    </AccountDashboardFrame>
  )
}
