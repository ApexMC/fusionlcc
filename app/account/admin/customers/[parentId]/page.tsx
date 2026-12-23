import { Suspense } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { AlertTriangle, CreditCard, ExternalLink, Mail, MapPin, NotebookPen, Phone, Users } from "lucide-react"

import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import {
  FamilyCreditDialog,
  FamilyNoteForm,
  PaymentReminderButton,
} from "@/components/account/admin/family/family_actions"
import { AccountDashboardFrame, AccountSectionHeader } from "@/components/account/dashboard_navigation"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import { LinkedFamilyLink } from "@/components/account/parents/payment_status_badge"
import { ListRowsSkeleton, LoadingRegion } from "@/components/account/skeletons"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatPhoneNumber } from "@/functions/shared_functions"
import { getActivityEntries } from "@/lib/account/activity-log"
import { getFamilyAttendanceSummaries } from "@/lib/account/attendance-data"
import { getAuthorizedAccountsForFamily, getLinkedFamilyForUser } from "@/lib/account/authorized-accounts"
import { formatBillingMoney } from "@/lib/account/customer-billing-types"
import { fetchParentEnrollmentData } from "@/lib/account/data/parent"
import { familyAccessLevelDetails } from "@/lib/account/family-access"
import { getFamilyNotes } from "@/lib/account/family-notes"
import { getFamilyCustomerIds, getFamilyStripeSummary } from "@/lib/account/family-stripe"
import type { LinkedFamily } from "@/lib/account/parent-enrollments"
import { fetchCoachProfiles } from "@/lib/account/data/time-clock"
import { organizationTimeZone } from "@/lib/date_keys"
import { createAdminClient } from "@/lib/supabase/admin"
import { FamilyBillingSkeleton } from "./family_skeletons"

type FamilyParent = {
  parent_id: string | number
  user_id: string | null
  first_name: string | null
  last_name: string | null
  email: string | null
  phone: string | null
  address: string | null
  city: string | null
  state: string | null
  zip_code: string | null
  stripe_customer_id: string | null
}

function formatDateTime(value: string | number | null, withTime = false) {
  if (value === null) return "—"
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value)
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date)
}

function SectionCard({ title, icon: Icon, actions, children }: {
  title: string
  icon: typeof Users
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card className="bg-white dark:bg-black">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Icon className="size-5" aria-hidden="true" />
          {title}
        </CardTitle>
        {actions}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function balanceLabel(amount: number, currency: string) {
  if (amount < 0) return `${formatBillingMoney(-amount, currency)} credit`
  if (amount > 0) return `${formatBillingMoney(amount, currency)} owed`
  return formatBillingMoney(0, currency)
}

function sumByCurrency<T>(items: T[], currency: (item: T) => string, amount: (item: T) => number) {
  const totals = new Map<string, number>()
  for (const item of items) totals.set(currency(item), (totals.get(currency(item)) ?? 0) + amount(item))
  return [...totals]
}

async function FamilyBilling({ parent, familyName, linkedFamily }: {
  parent: FamilyParent
  familyName: string
  linkedFamily: LinkedFamily | null
}) {
  const parentId = String(parent.parent_id)

  let summary
  try {
    const customerIds = await getFamilyCustomerIds(parent)
    summary = customerIds.length ? await getFamilyStripeSummary(customerIds) : null
  } catch (error) {
    console.error("Family Stripe summary could not be loaded", error)
    return (
      <SectionCard title="Billing" icon={CreditCard}>
        <p className="text-sm text-destructive">Stripe billing details could not be loaded.</p>
      </SectionCard>
    )
  }

  if (!summary) {
    return (
      <SectionCard title="Billing" icon={CreditCard}>
        <p className="text-sm text-muted-foreground">
          {linkedFamily ? (
            <>Billing for this person&apos;s family, including anything they pay for, is on the family page for <LinkedFamilyLink linkedFamily={linkedFamily} />.</>
          ) : "This family has no Stripe billing account yet. One is created at their first checkout."}
        </p>
      </SectionCard>
    )
  }

  const failed = summary.invoices.filter((invoice) => invoice.failed)
  const multipleAccounts = summary.accounts.length > 1
  const accountLabel = (customerId: string) =>
    summary.accounts.find((account) => account.customerId === customerId)?.label ?? "Billing account"
  const balances = sumByCurrency(summary.accounts.filter((account) => !account.deleted), (account) => account.currency, (account) => account.balance)
  const failedTotals = sumByCurrency(failed, (invoice) => invoice.currency, (invoice) => invoice.amountRemaining)
  const cards = summary.accounts.flatMap((account) => account.cards.map((card) => ({ ...card, customerId: account.customerId })))
  const otherMethods = summary.accounts.flatMap((account) => account.otherMethods.map((method) => ({ ...method, customerId: account.customerId })))
  const payers = summary.accounts.flatMap((account) => {
    const payer = account.name && account.email ? `${account.name} (${account.email})` : account.name ?? account.email
    return payer ? [{ customerId: account.customerId, payer }] : []
  })
  const creditAccounts = summary.accounts
    .filter((account) => !account.deleted)
    .map((account) => ({ customerId: account.customerId, label: account.email ? `${account.label} (${account.email})` : account.label }))

  return (
    <SectionCard
      title="Billing"
      icon={CreditCard}
      actions={
        <div className="flex flex-wrap gap-2">
          <PaymentReminderButton parentId={parentId} disabled={!failed.length || !parent.email} />
          <FamilyCreditDialog parentId={parentId} familyName={familyName} accounts={creditAccounts} />
        </div>
      }
    >
      {multipleAccounts ? (
        <p className="mb-3 text-xs text-muted-foreground">
          This family is billed through {summary.accounts.length} Stripe customers. Totals below cover all of them.
        </p>
      ) : null}
      {payers.length ? (
        <ul className="mb-3 text-sm">
          {payers.map(({ customerId, payer }) => (
            <li key={customerId} className="break-words">
              <span className="text-muted-foreground">{multipleAccounts ? `${accountLabel(customerId)} billed to` : "Billed to"}</span>{" "}
              {payer}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-background p-3">
          <div className="text-xs text-muted-foreground">Account balance</div>
          <div className="mt-1 text-lg font-semibold">
            {balances.length ? balances.map(([currency, amount]) => balanceLabel(amount, currency)).join(" + ") : formatBillingMoney(0, "usd")}
          </div>
        </div>
        <div className="rounded-lg border bg-background p-3">
          <div className="text-xs text-muted-foreground">
            {cards.length + otherMethods.length > 1 ? "Payment methods on file" : "Payment method on file"}
          </div>
          {cards.length || otherMethods.length ? (
            <ul className="mt-1 space-y-1">
              {cards.map((card) => (
                <li key={card.paymentMethodId}>
                  <div className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                    {`${card.brand ?? "Card"} •••• ${card.last4 ?? "????"}`}
                    {card.expired ? <Badge variant="destructive">Expired</Badge> : null}
                    {card.expiresSoon ? <Badge variant="warning">Expires soon</Badge> : null}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Expires {card.expMonth}/{card.expYear}
                    {card.source === "subscription" ? " · Used by a subscription" : " · Default"}
                    {multipleAccounts ? ` · ${accountLabel(card.customerId)}` : ""}
                  </div>
                </li>
              ))}
              {otherMethods.map((method) => (
                <li key={method.paymentMethodId}>
                  <div className="text-lg font-semibold">{method.label}</div>
                  <div className="break-words text-xs text-muted-foreground">
                    {[
                      method.detail,
                      method.source === "subscription" ? "Used by a subscription" : "Default",
                      multipleAccounts ? accountLabel(method.customerId) : null,
                    ].filter(Boolean).join(" · ")}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-1 text-lg font-semibold">None</div>
          )}
        </div>
        <div className="rounded-lg border bg-background p-3">
          <div className="text-xs text-muted-foreground">Failed or overdue</div>
          <div className="mt-1 text-lg font-semibold">
            {failedTotals.length
              ? failedTotals.map(([currency, amount]) => formatBillingMoney(amount, currency)).join(" + ")
              : "None"}
          </div>
        </div>
      </div>

      {summary.subscriptions.length ? (
        <div className="mt-4 space-y-2">
          <h3 className="text-sm font-semibold">Subscriptions</h3>
          <ul className="divide-y rounded-lg border text-sm">
            {summary.subscriptions.map((subscription) => (
              <li key={subscription.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>
                  {subscription.label}
                  {multipleAccounts ? <span className="text-xs text-muted-foreground"> · {accountLabel(subscription.customerId)}</span> : null}
                </span>
                <span className="flex items-center gap-2 text-muted-foreground">
                  {subscription.endsAt
                    ? `Ends ${formatDateTime(subscription.endsAt)}`
                    : subscription.currentPeriodEnd ? `Renews ${formatDateTime(subscription.currentPeriodEnd)}` : null}
                  <EnrollmentStatusBadge status={subscription.status} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-4 space-y-2">
        <h3 className="text-sm font-semibold">Recent invoices</h3>
        {summary.invoices.length ? (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm tabular-nums">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Description</th>
                  <th className="px-3 py-2 font-medium">Amount</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium"><span className="sr-only">Link</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {summary.invoices.map((invoice) => (
                  <tr key={invoice.invoiceId}>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(invoice.created)}</td>
                    <td className="px-3 py-2">
                      {invoice.description ?? invoice.number ?? "Invoice"}
                      {multipleAccounts ? <div className="text-xs text-muted-foreground">{accountLabel(invoice.customerId)}</div> : null}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{formatBillingMoney(invoice.amountDue, invoice.currency)}</td>
                    <td className="px-3 py-2">
                      {invoice.failed ? (
                        <Badge variant="destructive">{invoice.attemptCount ? "Payment failed" : "Overdue"}</Badge>
                      ) : (
                        <EnrollmentStatusBadge status={invoice.status ?? "unknown"} />
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {invoice.hostedInvoiceUrl ? (
                        <a className="inline-flex items-center gap-1 text-xs font-medium underline" href={invoice.hostedInvoiceUrl} target="_blank" rel="noreferrer">
                          View <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No invoices yet.</p>
        )}
      </div>
    </SectionCard>
  )
}

async function FamilyActivity({ parentId }: { parentId: string }) {
  const { entries, available } = await getActivityEntries({ entityType: "parent", entityId: parentId, limit: 25 })
  const actors = await fetchCoachProfiles(entries.flatMap((entry) => (entry.actorUserId ? [entry.actorUserId] : [])))

  if (!available) {
    return <p className="text-sm text-muted-foreground">Apply the dashboard migration to record staff activity.</p>
  }

  return entries.length ? (
    <ul className="space-y-2 text-sm">
      {entries.map((entry) => (
        <li key={entry.activityId} className="rounded-lg border bg-background px-3 py-2">
          <div>{entry.summary}</div>
          <div className="text-xs text-muted-foreground">
            {entry.actorUserId ? actors.get(entry.actorUserId)?.coachName ?? "Staff" : "System"} · {formatDateTime(entry.createdAt, true)}
          </div>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-muted-foreground">No staff activity recorded for this family yet.</p>
  )
}

export default async function FamilyDetailPage({ params }: { params: Promise<{ parentId: string }> }) {
  await requireAdminOwnerAccountSession()
  const { parentId } = await params

  if (!/^[\w-]{1,64}$/.test(parentId)) notFound()

  const { data: parent, error } = await createAdminClient()
    .from("Parents")
    .select("parent_id,user_id,first_name,last_name,email,phone,address,city,state,zip_code,stripe_customer_id")
    .eq("parent_id", parentId)
    .maybeSingle<FamilyParent>()

  if (error) throw new Error(error.message)
  if (!parent) notFound()

  const familyName = [parent.first_name, parent.last_name].filter(Boolean).join(" ") || `Family #${parent.parent_id}`
  const [enrollmentData, authorizedAccounts, attendance, notes, linkedFamily] = await Promise.all([
    parent.user_id ? fetchParentEnrollmentData(parent.user_id) : null,
    parent.user_id ? getAuthorizedAccountsForFamily(parent.user_id).catch(() => []) : [],
    parent.user_id ? getFamilyAttendanceSummaries(parent.user_id).catch(() => null) : null,
    getFamilyNotes(parentId),
    parent.user_id ? getLinkedFamilyForUser(parent.user_id).catch((linkError) => {
      console.error("The linked family could not be loaded", linkError)
      return null
    }) : null,
  ])
  const noteAuthors = await fetchCoachProfiles(notes.notes.flatMap((note) => (note.createdBy ? [note.createdBy] : [])))
  const address = [parent.address, [parent.city, parent.state].filter(Boolean).join(", "), parent.zip_code]
    .filter(Boolean)
    .join(" ")
  const route = adminDashboardRoutes.customers

  return (
    <AccountDashboardFrame className="max-w-6xl">
      <AccountSectionHeader
        title={familyName}
        description="Contacts, athletes, enrollments, billing, and notes for this family."
        icon={route.icon}
        backHref="/account/admin/customers"
        backLabel="Customers"
      />

      {linkedFamily ? (
        <p className="rounded-lg border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          {familyName} is an authorized account ({familyAccessLevelDetails[linkedFamily.accessLevel].label.toLowerCase()})
          on another family. Their athletes, enrollments, and billing are on the family page for{" "}
          <LinkedFamilyLink linkedFamily={linkedFamily} />.
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <SectionCard title="Contacts" icon={Users}>
          <div className="space-y-3 text-sm">
            <div className="font-semibold">{familyName} <span className="font-normal text-muted-foreground">· {linkedFamily ? "Authorized account" : "Primary"}</span></div>
            <div className="flex items-center gap-2"><Mail className="size-4 text-muted-foreground" />{parent.email ?? "No email"}</div>
            <div className="flex items-center gap-2"><Phone className="size-4 text-muted-foreground" />{parent.phone ? formatPhoneNumber(String(parent.phone)) : "No phone"}</div>
            <div className="flex items-center gap-2"><MapPin className="size-4 text-muted-foreground" />{address || "No address"}</div>
            {authorizedAccounts.length ? (
              <div className="space-y-2 border-t pt-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Authorized accounts</div>
                {authorizedAccounts.map((account) => (
                  <div key={account.accountId}>
                    <div className="font-medium">{account.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {[account.email, account.phone].filter(Boolean).join(" · ")} · {familyAccessLevelDetails[account.accessLevel].label}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </SectionCard>

        <SectionCard title="Athletes & enrollments" icon={Users}>
          {enrollmentData?.athletes.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {enrollmentData.athletes.map((athlete) => {
                const summary = attendance?.byAthlete[athlete.athleteId]
                return (
                  <div key={athlete.athleteId} className="space-y-2 rounded-lg border bg-background p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{athlete.athleteName}</span>
                      <Link
                        className="text-xs font-medium underline"
                        href={`/account/admin/athletes?athlete=${encodeURIComponent(athlete.athleteId)}`}
                      >
                        Attendance
                      </Link>
                    </div>
                    {[...athlete.enrollments.map((enrollment) => ({
                      key: `class-${enrollment.enrollmentId}`,
                      name: enrollment.className,
                      schedule: enrollment.scheduleLabel,
                      status: enrollment.status,
                      subscription: enrollment.subscriptionStatus,
                    })), ...athlete.cheerEnrollments.map((enrollment) => ({
                      key: `cheer-${enrollment.enrollmentId}`,
                      name: enrollment.teamName,
                      schedule: enrollment.scheduleLabel,
                      status: enrollment.status,
                      subscription: enrollment.subscriptionStatus,
                    }))].map((item) => (
                      <div key={item.key} className="rounded-md border px-2 py-1.5">
                        <div className="font-medium">{item.name}</div>
                        {item.schedule ? <div className="text-xs text-muted-foreground">{item.schedule}</div> : null}
                        <div className="mt-1 flex flex-wrap gap-1">
                          <EnrollmentStatusBadge status={item.status} />
                          {item.subscription ? <EnrollmentStatusBadge status={item.subscription} /> : null}
                        </div>
                      </div>
                    ))}
                    {!athlete.enrollments.length && !athlete.cheerEnrollments.length ? (
                      <p className="text-xs text-muted-foreground">No enrollments.</p>
                    ) : null}
                    {summary?.policyApplies ? (
                      <div className="text-xs text-muted-foreground">
                        {summary.categories.map((category) => (
                          <div key={category.category}>
                            {category.label}: {category.excused} excused ({category.excusedRemaining} left) · {category.unexcused} unexcused ({category.unexcusedRemaining} left)
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {linkedFamily ? (
                <>Athletes are on the family page for <LinkedFamilyLink linkedFamily={linkedFamily} />.</>
              ) : "No athletes on this family account."}
            </p>
          )}
        </SectionCard>
      </div>

      <Suspense
        fallback={
          <SectionCard title="Billing" icon={CreditCard}>
            <LoadingRegion label="Loading Stripe billing…">
              <FamilyBillingSkeleton />
            </LoadingRegion>
          </SectionCard>
        }
      >
        <FamilyBilling parent={parent} familyName={familyName} linkedFamily={linkedFamily} />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Staff notes" icon={NotebookPen}>
          {notes.available ? (
            <div className="space-y-3">
              <FamilyNoteForm parentId={parentId} />
              {notes.notes.map((note) => (
                <div key={note.noteId} className="rounded-lg border bg-background px-3 py-2 text-sm">
                  <p className="whitespace-pre-wrap">{note.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {note.createdBy ? noteAuthors.get(note.createdBy)?.coachName ?? "Staff" : "Staff"} · {formatDateTime(note.createdAt, true)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <AlertTriangle className="size-4" />
              Apply the dashboard migration to keep staff notes.
            </p>
          )}
        </SectionCard>
        <SectionCard title="Recent activity" icon={NotebookPen}>
          <Suspense
            fallback={
              <LoadingRegion label="Loading activity…">
                <ListRowsSkeleton rows={3} />
              </LoadingRegion>
            }
          >
            <FamilyActivity parentId={parentId} />
          </Suspense>
        </SectionCard>
      </div>
    </AccountDashboardFrame>
  )
}
