import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
    BillingError,
    getCustomerBalanceTotals,
    getCustomerBillingContext,
} from "@/lib/account/customer-billing";
import {
    formatBillingMoney,
    type BillingBalance,
} from "@/lib/account/customer-billing-types";
import { SectionLink } from "@/components/navigation/section-link";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPhoneNumber } from "@/functions/shared_functions";
import { AuthorizedAccounts } from "@/components/account/authorized_accounts";
import { getAuthorizedAccounts } from "@/lib/account/authorized-accounts";
import ManageAccountCard from "@/components/account/manage_account";
import AthleteCardList from "@/components/account/athletes/athlete_card";
import { getAccountSession, getParentForUser } from "@/lib/account/auth";
import { ParentEnrollments } from "@/components/account/parent_enrollments";
import { ParentBilling } from "@/components/account/parent_billing";
import { ParentSchedule } from "@/components/account/parent_schedule";
import { getAthleteAttendanceData } from "@/lib/account/attendance-data";
import { selectAttendanceSeason, summarizeAthleteAttendance, type AthleteAttendanceData } from "@/lib/account/attendance";
import ManageAthleteCard from "@/components/account/athletes/manage_athlete";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
    getAdminDashboardData,
    getCoachDashboardData,
    getParentDashboardData,
} from "@/lib/account/data";
import type {
    AdminDashboardData,
    CoachDashboardData,
    ClassSessionDisplayRecord,
    OperationsActionItem,
    ParentAthleteEnrollment,
    ParentRecord,
} from "@/lib/account/types";
import { getDateKey, getDateKeyInTimeZone } from "@/lib/date_keys";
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
} from "lucide-react";
import {
    adminDashboardRoutes,
    coachDashboardRoutes,
} from "@/components/account/dashboard_routes";
import {
    AccountDashboardFrame,
    DashboardHeader,
    DashboardLinkGrid,
    DashboardStatCard,
    DashboardStatGrid,
    type DashboardNavItem,
    type DashboardStat,
} from "@/components/account/dashboard_navigation";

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
    adminDashboardRoutes.schedules,
    adminDashboardRoutes.sessions,
    adminDashboardRoutes.timeClock,
    adminDashboardRoutes.reporting,
    adminDashboardRoutes.announcements,
] satisfies DashboardNavItem[];

const coachDashboardSections = [
    coachDashboardRoutes.sessions,
    coachDashboardRoutes.timeClock,
] satisfies DashboardNavItem[];

function normalizeSessionStatus(status: string | null | undefined) {
    return status?.trim().toLowerCase() || "scheduled";
}

function isFutureScheduledSession(
    session: ClassSessionDisplayRecord,
    todayDateKey: string
) {
    const dateKey = getDateKey(session.sessionDate);

    return (
        Boolean(dateKey && dateKey > todayDateKey) &&
        normalizeSessionStatus(session.status) === "scheduled"
    );
}

function needsAttendanceReview(
    session: ClassSessionDisplayRecord,
    todayDateKey: string
) {
    const normalizedStatus = normalizeSessionStatus(session.status);

    if (normalizedStatus === "canceled" || normalizedStatus === "cancelled") {
        return false;
    }

    if (isFutureScheduledSession(session, todayDateKey)) {
        return false;
    }

    return (
        session.expectedAthletes.length > 0 &&
        session.expectedAthletes.some((athlete) => !athlete.attendanceStatus)
    );
}

function getUnfilledAttendanceSessionCount(
    sessions: ClassSessionDisplayRecord[]
) {
    const todayDateKey = getDateKeyInTimeZone();

    return sessions.filter((session) =>
        needsAttendanceReview(session, todayDateKey)
    ).length;
}

function findActionItem(
    dashboardData: AdminDashboardData,
    label: string
): OperationsActionItem | undefined {
    return dashboardData.actionItems.find((item) => item.label === label);
}

function countLabel(value: number, singular: string, plural = `${singular}s`) {
    return `${value.toLocaleString()} ${value === 1 ? singular : plural}`;
}

function attendanceReviewLabel(value: number) {
    return `${countLabel(value, "session")} ${
        value === 1 ? "needs" : "need"
    } attendance`;
}

function actionBadge(
    item: OperationsActionItem | undefined,
    singular: string,
    plural = `${singular}s`
) {
    return item ? countLabel(Number(item.value) || 0, singular, plural) : undefined;
}

function getAdminDashboardLinks(
    dashboardData: AdminDashboardData,
    attendanceData: AthleteAttendanceData
): DashboardNavItem[] {
    const attendanceSeason = selectAttendanceSeason(attendanceData.seasons, attendanceData.today);
    const attendanceSummaries = attendanceSeason ? summarizeAthleteAttendance(attendanceData, attendanceSeason) : [];
    const attendanceAttention = attendanceSummaries.filter((athlete) => ["approaching", "at-limit", "over-limit"].includes(athlete.standing)).length;
    const reviewQueue = dashboardData.reviewQueue;
    const billingSetup = findActionItem(dashboardData, "Class billing setup");
    const totalEnrollments =
        dashboardData.allEnrollments.length + dashboardData.cheerEnrollments.length;
    const unfilledAttendanceSessions = getUnfilledAttendanceSessionCount(
        dashboardData.classSessions
    );
    const currentClassSchedules = dashboardData.classSchedules.filter(
        (schedule) => schedule.seasonIsActive
    );
    const activeSchedules = currentClassSchedules.filter(
        (schedule) => schedule.isActive
    ).length;
    const activeCheerSchedules = dashboardData.cheerSchedules.filter(
        (schedule) => schedule.isActive
    ).length;
    const pendingTimeEntries = dashboardData.timeClockReview.coaches.reduce(
        (total, coach) => total + coach.pendingCount,
        0
    );

    return adminDashboardSections.map((section) => {
        if (section.href.endsWith("/athletes")) {
            return {
                ...section,
                href: attendanceAttention ? `${section.href}?filter=attention` : section.href,
                badge: attendanceData.notices.length ? "Attendance setup incomplete" : attendanceSeason ? `${countLabel(attendanceAttention, "athlete")} near or over limits` : "Set up a season",
                tone: attendanceAttention || !attendanceSeason || attendanceData.notices.length ? "warning" : "default",
                detail: attendanceSeason?.name ?? "Add dates to track seasonal allowances",
            };
        }
        if (section.href.endsWith("/reporting")) {
            return {
                ...section,
                detail: countLabel(totalEnrollments, "enrollment record"),
            };
        }

        if (section.href.endsWith("/enrollments")) {
            return {
                ...section,
                badge: actionBadge(reviewQueue, "pending request"),
                tone: reviewQueue?.tone,
                detail: countLabel(totalEnrollments, "enrollment"),
            };
        }

        if (section.href.endsWith("/billing")) {
            return {
                ...section,
                badge: actionBadge(billingSetup, "setup gap"),
                tone: billingSetup?.tone,
                detail: `${countLabel(
                    dashboardData.classBilling.length,
                    "class",
                    "classes"
                )}, ${countLabel(dashboardData.cheerBilling.length, "cheer team")}`,
            };
        }

        if (section.href.endsWith("/schedules")) {
            return {
                ...section,
                detail: `${(
                    activeSchedules + activeCheerSchedules
                ).toLocaleString()} active of ${(
                    currentClassSchedules.length +
                    dashboardData.cheerSchedules.length
                ).toLocaleString()}`,
            };
        }

        if (section.href.endsWith("/sessions")) {
            return {
                ...section,
                detail: `${attendanceReviewLabel(
                    unfilledAttendanceSessions
                )}, ${countLabel(dashboardData.cheerSessions.length, "cheer session")}`,
            };
        }

        if (section.href.endsWith("/customers")) {
            return {
                ...section,
                detail: countLabel(Number(dashboardData.metrics.parentAccounts.value) || 0, "parent account"),
            };
        }

        if (section.href.endsWith("/time-clock")) {
            return {
                ...section,
                badge: countLabel(pendingTimeEntries, "pending entry"),
                tone: pendingTimeEntries ? "warning" : "success",
                detail: countLabel(
                    dashboardData.timeClockReview.coaches.length,
                    "coach",
                    "coaches"
                ),
            };
        }

        return {
            ...section,
        };
    });
}

function getAdminDashboardStats(
    dashboardData: AdminDashboardData
): DashboardStat[] {
    const reviewQueue = dashboardData.reviewQueue;
    const readyToBill = findActionItem(dashboardData, "Ready to bill");
    const { monthlyRecurringRevenue, parentAccounts } = dashboardData.metrics;

    return [
        {
            ...reviewQueue,
            href: "/account/admin/enrollments",
        },
        {
            label: "Ready to bill",
            value: readyToBill?.value ?? "0",
            href: Number(readyToBill?.value)
                ? "/account/admin/customers?payment=ready_to_pay"
                : "/account/admin/customers",
            detail: readyToBill?.detail,
            tone: readyToBill?.tone,
        },
        {
            ...monthlyRecurringRevenue,
            value: monthlyRecurringRevenue.available
                ? `$${monthlyRecurringRevenue.value}`
                : "Unavailable",
            href: "https://dashboard.stripe.com/subscriptions",
            tone:
                monthlyRecurringRevenue.available &&
                (monthlyRecurringRevenue.amountCents ?? 0) > 0
                    ? "success"
                    : "default",
        },
        {
            ...parentAccounts,
            href: "/account/admin/customers",
        },
    ];
}

function getCoachDashboardLinks(
    dashboardData: CoachDashboardData
): DashboardNavItem[] {
    const unfilledAttendanceSessions = getUnfilledAttendanceSessionCount(
        dashboardData.classSessions
    );

    return coachDashboardSections.map((section) => {
        if (section.href.endsWith("/sessions")) {
            return {
                ...section,
                detail: attendanceReviewLabel(unfilledAttendanceSessions),
            };
        }

        return {
            ...section,
            badge: dashboardData.timeClock.activeEntry ? "Clocked in" : "Ready",
            tone: dashboardData.timeClock.activeEntry ? "success" : "default",
            detail: countLabel(
                dashboardData.timeClock.recentEntries.length,
                "recent entry",
                "recent entries"
            ),
        };
    });
}

function getCoachDashboardStats(
    dashboardData: CoachDashboardData
): DashboardStat[] {
    const unfilledAttendanceSessions = getUnfilledAttendanceSessionCount(
        dashboardData.classSessions
    );

    return [
        {
            label: "Session Attendance",
            value: unfilledAttendanceSessions.toLocaleString(),
            detail: unfilledAttendanceSessions
                ? "Need attendance review"
                : "Attendance is caught up",
            tone: unfilledAttendanceSessions ? "warning" : "success",
        },
        {
            label: "Time clock",
            value: dashboardData.timeClock.activeEntry ? "Active" : "Ready",
            detail: dashboardData.timeClock.activeEntry
                ? "You are currently clocked in"
                : "No active shift",
            tone: dashboardData.timeClock.activeEntry ? "success" : "default",
        },
    ];
}

function formatParentName(parent: ParentRecord | null) {
    return (
        [parent?.first_name, parent?.last_name].filter(Boolean).join(" ") ||
        "Family profile"
    );
}

function formatParentAddress(parent: ParentRecord | null) {
    const cityState = [parent?.city, parent?.state].filter(Boolean).join(", ");
    const secondLine = [cityState, parent?.zip_code].filter(Boolean).join(" ");

    return [parent?.address, secondLine].filter(Boolean).join(", ");
}

function getParentEnrollments(athletes: ParentAthleteEnrollment[]) {
    return athletes.flatMap((athlete) => [
        ...athlete.enrollments,
        ...athlete.cheerEnrollments,
    ]);
}

function normalizeEnrollmentStatusValue(status: string | null | undefined) {
    return status?.trim().toLowerCase() ?? "";
}

type ParentEnrollmentSummary = {
    status: string;
    subscriptionStatus: string | null;
};

function getParentEnrollmentCounts(enrollments: ParentEnrollmentSummary[]) {
    return enrollments.reduce(
        (counts, enrollment) => {
            const enrollmentStatus = normalizeEnrollmentStatusValue(
                enrollment.status
            );
            const subscriptionStatus = normalizeEnrollmentStatusValue(
                enrollment.subscriptionStatus
            );

            if (
                enrollmentStatus === "active" ||
                subscriptionStatus === "active" ||
                subscriptionStatus === "trialing"
            ) {
                counts.active += 1;
            }

            if (enrollmentStatus === "approved") {
                counts.approved += 1;
            }

            return counts;
        },
        {
            active: 0,
            approved: 0,
        }
    );
}

function getParentDashboardStats({
    athleteCount,
    enrollments,
    weeklyEventCount,
}: {
    athleteCount: number;
    enrollments: ParentEnrollmentSummary[];
    weeklyEventCount: number;
}): DashboardStat[] {
    const counts = getParentEnrollmentCounts(enrollments);

    return [
        {
            label: "Athletes",
            value: athleteCount.toLocaleString(),
            href: "#athletes",
            detail: athleteCount
                ? countLabel(athleteCount, "athlete")
                : "Add an athlete to request classes",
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
    ];
}

const creditBalanceHref = "#credit-balance";

// Uses the same Stripe balance as the Subscriptions & Payments section.
// Stripe signs: a negative amount is available credit; positive is carried
// forward to the next invoice.
function getParentCreditStat(balances: BillingBalance[]): DashboardStat {
    const nonZeroBalances = balances.filter((balance) => balance.amount !== 0);

    if (!nonZeroBalances.length) {
        return {
            label: "Account credit",
            value: formatBillingMoney(0, balances[0]?.currency ?? "usd"),
            href: creditBalanceHref,
            detail: balances.length ? "No credit available" : "No billing account yet",
            tone: "default",
        };
    }

    if (nonZeroBalances.length > 1) {
        return {
            label: "Account balance",
            value: "See billing",
            href: creditBalanceHref,
            detail: "Balances in more than one currency",
            tone: "default",
        };
    }

    const [{ amount, currency }] = nonZeroBalances;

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
          };
}

async function ParentCreditStat() {
    let stat: DashboardStat;

    try {
        const context = await getCustomerBillingContext();
        stat = getParentCreditStat(await getCustomerBalanceTotals(context));
    } catch (error) {
        if (!(error instanceof BillingError)) {
            console.error("Parent dashboard credit balance could not be loaded", error);
        }

        stat = {
            label: "Account credit",
            value: "Unavailable",
            href: creditBalanceHref,
            detail: "Your billing balance could not be loaded",
            tone: "default",
        };
    }

    return <DashboardStatCard stat={stat} />;
}

export default async function AccountPage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const session = await getAccountSession();

    if (!session) {
        redirect("/login");
    }

    /*Parent Account Page*/
    if (session.isParent && !session.isOwner && !session.isAdmin && !session.isCoach) {
        const supabase = createAdminClient();
        const primaryUserId = session.primaryUserId ?? session.userId;
        const isAuthorizedAccount = primaryUserId !== session.userId;
        const todayDateKey = getDateKeyInTimeZone();
        const [parent, authorizedAccounts, athletesResult, parentEnrollmentData, query] = await Promise.all([
            getParentForUser(primaryUserId),
            getAuthorizedAccounts(),
            supabase
                .from("Athletes")
                .select("athlete_id, first_name, last_name, dob, phone, shirt_size, gender")
                .eq("user_id", primaryUserId)
                .order("last_name", { ascending: true })
                .order("first_name", { ascending: true }),
            getParentDashboardData(primaryUserId, todayDateKey),
            searchParams,
        ]);
        const { data: athletes, error: athletesError } = athletesResult;

        if (athletesError) {
            throw new Error(athletesError.message);
        }

        const athleteCards = (athletes ?? []).map((athlete) => ({
            ...athlete,
            athlete_id: Number(athlete.athlete_id),
        }));
        const checkoutCanceled = query.checkout === "canceled";
        const parentEnrollments = getParentEnrollments(parentEnrollmentData.athletes);
        const parentAddress = formatParentAddress(parent);
            
        return (
            <AccountDashboardFrame>
                <DashboardHeader
                    eyebrow="Parent"
                    title="Parent Dashboard"
                    description="A family view of your athletes, personal schedule, enrollment requests, and billing status."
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
                                    Manage billing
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
                        Checkout was canceled and no payment was made. You can
                        pay for an approved enrollment at any time from the
                        Enrollments section below.
                    </p>
                ) : null}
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
                <section
                    id="family-profile"
                    className="grid scroll-mt-24 mb-8 w-full grid-cols-1 gap-4 lg:grid-cols-1"
                    aria-label="Family profile"
                >
                    <Card className="rounded-lg w-full bg-white dark:bg-black">
                        <CardHeader className="flex flex-row items-start justify-between gap-4">
                            <div>
                                <CardTitle className="text-xl font-semibold">Family profile</CardTitle>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    Your primary account and authorized family members.
                                </p>
                            </div>
                            {parent ? (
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
                                    <div className="flex items-center gap-2 rounded-lg border bg-background p-3">
                                        <Phone className="size-4 shrink-0 text-muted-foreground" />
                                        <div className="min-w-0">
                                            <div className="text-xs text-muted-foreground">
                                                Phone
                                            </div>
                                            <div className="truncate text-sm font-medium">
                                                {parent?.phone
                                                    ? formatPhoneNumber(String(parent.phone))
                                                    : "Not provided"}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 rounded-lg border bg-background p-3">
                                        <Mail className="size-4 shrink-0 text-muted-foreground" />
                                        <div className="min-w-0">
                                            <div className="text-xs text-muted-foreground">
                                                Email
                                            </div>
                                            <div className="truncate text-sm font-medium">
                                                {parent?.email ?? "Not provided"}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 rounded-lg border bg-background p-3 sm:col-span-2">
                                        <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                                        <div className="min-w-0">
                                            <div className="text-xs text-muted-foreground">
                                                Address
                                            </div>
                                            <div className="text-sm font-medium">
                                                {parentAddress || "Not provided"}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            {isAuthorizedAccount ? (
                                <p className="rounded-lg border bg-muted/50 p-4 text-sm text-muted-foreground">
                                    You are signed in with authorized access to this family account.
                                </p>
                            ) : null}
                            <AuthorizedAccounts accounts={authorizedAccounts} canManage={!isAuthorizedAccount} />
                        </CardContent>
                    </Card>
                </section>

                <div className="grid min-w-0 grid-cols-1 items-start gap-6 md:grid-cols-2">
                    <section
                        id="athletes"
                        className="min-w-0 scroll-mt-24 space-y-3"
                        aria-label="Athletes"
                    >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h2 className="text-2xl font-bold mb-2 text-zinc-900 dark:text-zinc-50">
                                    Athletes
                                </h2>
                                <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">
                                    <ListChecks className="size-4" />
                                    {countLabel(athleteCards.length, "record")}
                                </div>
                            </div>
                            <ManageAthleteCard
                                icon={
                                    <>
                                        <Plus className="size-4" />
                                        Add athlete
                                    </>
                                }
                            />
                        </div>
                        {athleteCards.length ? (
                            <AthleteCardList
                                athletes={athleteCards}
                            />
                        ) : (
                            <Card className="rounded-lg border-dashed bg-white dark:bg-black">
                                <CardContent className="py-8 text-sm text-muted-foreground">
                                    Add an athlete before requesting a class.
                                </CardContent>
                            </Card>
                        )}
                    </section>

                    <section
                        id="enrollments"
                        className="min-w-0 scroll-mt-24 space-y-3"
                        aria-label="Enrollments"
                    >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <div>
                                    <h2 className="flex items-center gap-2 mb-2 text-2xl font-bold text-zinc-900 dark:text-zinc-50">
                                        <BadgeCheck className="size-5" />
                                        Enrollments
                                    </h2>
                                </div>
                                <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">
                                    <ListChecks className="size-4" />
                                    {countLabel(parentEnrollments.length, "record")}
                                </div>
                            </div>
                        </div>
                        <ParentEnrollments
                            athletes={parentEnrollmentData.athletes}
                            classOptions={parentEnrollmentData.classOptions}
                        />
                    </section>
                </div>
                <ParentBilling />
                <ParentSchedule
                    {...parentEnrollmentData.calendar}
                    todayDateKey={todayDateKey}
                />
            </AccountDashboardFrame>
        );
    }

    /*Owner & Admin Management Dashboard*/
    else if (session.isAdmin || session.isOwner) {
        const [dashboardData, attendanceData] = await Promise.all([
            getAdminDashboardData(), getAthleteAttendanceData(),
        ]);

        return (
            <AccountDashboardFrame>
                <DashboardHeader
                    eyebrow={session.isOwner ? "Owner" : "Admin"}
                    title="Dashboard"
                    description="Jump straight into the workspace you need."
                />
                <DashboardStatGrid stats={getAdminDashboardStats(dashboardData)} />
                <div className="h-0.5 w-full bg-zinc-700"></div>
                <DashboardLinkGrid items={getAdminDashboardLinks(dashboardData, attendanceData)} />
            </AccountDashboardFrame>
        );
    }

    /*Coach Dashboard*/
    else if (session.isCoach) {
        const dashboardData = await getCoachDashboardData(session.userId);

        return (
            <AccountDashboardFrame className="max-w-5xl">
                <DashboardHeader
                    eyebrow="Coach"
                    title="Coach Dashboard"
                    description="Open your session review or time clock workspace without sorting through admin tools."
                />
                <DashboardStatGrid stats={getCoachDashboardStats(dashboardData)} />
                <DashboardLinkGrid
                    items={getCoachDashboardLinks(dashboardData)}
                    className="xl:grid-cols-2"
                />
            </AccountDashboardFrame>
        );
    }

    return redirect("/login");
}
