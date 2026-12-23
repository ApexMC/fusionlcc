"use client"

import * as React from "react"
import { Link2, X } from "lucide-react"
import Link from "next/link"

import { cancelUnlinkedSubscription, linkSubscription } from "@/app/actions/subscription-links"
import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { SmartSelect } from "@/components/ui/smart-select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useToast } from "@/components/ui/toast"
import { formatBillingMoney, isOverdueSubscription } from "@/lib/account/customer-billing-types"
import {
  checkSubscriptionLink,
  isLikelyLink,
  subscriptionLinkRoleLabels,
  type LinkableEnrollment,
} from "@/lib/account/subscription-link"
import type { UnlinkedSubscription, UnlinkedSubscriptionsData } from "@/lib/account/unlinked-subscriptions"
import { organizationTimeZone } from "@/lib/date_keys"

function formatDate(seconds: number) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(seconds * 1000))
}

function customerLabel(subscription: UnlinkedSubscription) {
  return subscription.customerName ?? subscription.customerEmail ?? subscription.customerId
}

function amountLabel({ amount, currency, interval, intervalCount }: UnlinkedSubscription) {
  if (amount === null) return "Varies"
  const price = formatBillingMoney(amount, currency)
  if (!interval) return price
  return intervalCount === 1 ? `${price} / ${interval}` : `${price} every ${intervalCount} ${interval}s`
}

function renewalLabel({ endsAt, paused, renewsAt }: UnlinkedSubscription) {
  if (endsAt) return `Ends ${formatDate(endsAt)}`
  if (paused) return "Payments paused"
  return renewsAt ? formatDate(renewsAt) : "—"
}

const enrollmentKey = (enrollment: LinkableEnrollment) => `${enrollment.kind}:${enrollment.enrollmentId}`

function CustomerCell({ subscription }: { subscription: UnlinkedSubscription }) {
  const label = customerLabel(subscription)

  return (
    <div className="min-w-0">
      <div className="font-medium break-words">{label}</div>
      {subscription.customerEmail && subscription.customerEmail !== label ? (
        <div className="text-xs break-all text-muted-foreground">{subscription.customerEmail}</div>
      ) : null}
      {subscription.family ? (
        <Link
          href={`/account/admin/customers/${encodeURIComponent(subscription.family.parentId)}`}
          className="text-xs underline"
        >
          {subscription.family.name}&apos;s family
        </Link>
      ) : null}
    </div>
  )
}

function ProductCell({ subscription }: { subscription: UnlinkedSubscription }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span>{subscription.productName}</span>
      {subscription.status === "active" ? null : <EnrollmentStatusBadge status={subscription.status} />}
      <span className="text-xs text-muted-foreground">Created {formatDate(subscription.created)}</span>
    </div>
  )
}

function SubscriptionSummary({ subscription }: { subscription: UnlinkedSubscription }) {
  return (
    <div className="rounded-lg border bg-muted/40 p-3 text-sm">
      <div className="font-medium">{subscription.productName}</div>
      <div className="text-muted-foreground">
        {amountLabel(subscription)}
        {subscription.discounted ? " before discounts" : ""}
      </div>
      <div className="mt-1 font-mono text-xs break-all text-muted-foreground">
        {subscription.subscriptionId}
      </div>
    </div>
  )
}

function LinkSubscriptionDialog({
  subscription,
  enrollments,
  onClose,
}: {
  subscription: UnlinkedSubscription
  enrollments: LinkableEnrollment[]
  onClose: () => void
}) {
  const [selectedKey, setSelectedKey] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const { toast } = useToast()
  const { options, blocked } = React.useMemo(() => {
    const results = enrollments
      .map((enrollment) => ({
        enrollment,
        check: checkSubscriptionLink(subscription, enrollment),
        likely: isLikelyLink(subscription, enrollment),
      }))
      .sort(
        (first, second) =>
          Number(second.likely) - Number(first.likely) ||
          first.enrollment.athleteName.localeCompare(second.enrollment.athleteName)
      )

    return {
      options: results.flatMap(({ enrollment, check, likely }) => (check.ok ? [{ enrollment, check, likely }] : [])),
      // The customer's own enrollments that cannot take it, and why.
      blocked: results.flatMap(({ enrollment, check, likely }) =>
        likely && !check.ok ? [{ enrollment, message: check.message }] : []),
    }
  }, [enrollments, subscription])
  const selected = options.find(({ enrollment }) => enrollmentKey(enrollment) === selectedKey)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    setSaving(true)
    setError(null)

    try {
      const result = await linkSubscription({
        subscriptionId: subscription.subscriptionId,
        kind: selected.enrollment.kind,
        enrollmentId: selected.enrollment.enrollmentId,
      })

      if (!result.ok) {
        setError(result.message)
        return
      }

      toast({ title: "Subscription linked", description: result.message, variant: "success" })
      onClose()
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <DialogContent className="sm:max-w-lg">
      <form onSubmit={handleSubmit}>
        <DialogHeader>
          <DialogTitle>Link Subscription</DialogTitle>
          <DialogDescription>
            Choose the enrollment {customerLabel(subscription)} is paying for.
          </DialogDescription>
        </DialogHeader>
        <div className="my-6 grid gap-4">
          <SubscriptionSummary subscription={subscription} />
          {options.length ? (
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Enrollment</span>
              <SmartSelect
                value={selectedKey}
                onValueChange={(value) => {
                  setSelectedKey(value)
                  setError(null)
                }}
                options={[
                  { value: "", label: "Choose an enrollment", disabled: true },
                  ...options.map(({ enrollment, check, likely }) => ({
                    value: enrollmentKey(enrollment),
                    label: [
                      `${enrollment.athleteName}, ${enrollment.programName}`,
                      check.role === "class" ? null : check.role,
                      enrollment.parentName,
                      likely ? "likely match" : null,
                    ].filter(Boolean).join(" · "),
                    keywords: enrollment.parentEmail ? [enrollment.parentEmail] : undefined,
                  })),
                ]}
                placeholder="Choose an enrollment"
                searchPlaceholder="Search athlete, family, or class..."
                disabled={saving}
                className="h-10 w-full rounded-lg border border-input bg-background px-2 text-sm"
              />
            </label>
          ) : (
            <p className="text-sm">No enrollment can take this subscription.</p>
          )}
          {selected ? (
            <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
              <p>
                Saves as the <span className="font-medium">{subscriptionLinkRoleLabels[selected.check.role]}</span> for{" "}
                {selected.enrollment.athleteName}. The enrollment stays{" "}
                <span className="font-medium">{selected.enrollment.status}</span> for now.
              </p>
              {selected.check.note ? (
                <p className="text-amber-700 dark:text-amber-300">{selected.check.note}</p>
              ) : null}
              <p className="text-muted-foreground">
                {!selected.check.complete
                  ? "Cheer needs both tuition and a fee, so this enrollment stays incomplete until the other subscription is linked."
                  : selected.enrollment.kind === "cheer"
                    ? "This completes the pair. The next Stripe update sets the enrollment to match, and once active it cancels the athlete's class subscriptions, which cheer covers."
                    : "The next Stripe update for this subscription sets the enrollment to match."}
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {subscription.namedEnrollment
                ? `Stripe says this subscription is for ${subscription.namedEnrollment.kind} enrollment #${subscription.namedEnrollment.enrollmentId}, so only that one can be chosen. `
                : ""}
              An enrollment is listed when it is approved, has no subscription of this kind, and does not bill a
              different Stripe customer. For cheer, the team&apos;s tuition or fee price must be{" "}
              <span className="font-mono text-xs break-all">{subscription.priceIds.join(", ")}</span>.
            </p>
          )}
          {!selected && blocked.length ? (
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              <div className="font-medium">This customer&apos;s enrollments that cannot take it</div>
              <ul className="space-y-2">
                {blocked.map(({ enrollment, message }) => (
                  <li key={enrollmentKey(enrollment)}>
                    {enrollment.athleteName}, {enrollment.programName}
                    <div className="text-muted-foreground">{message}</div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">Cancel</Button>
          </DialogClose>
          <Button type="submit" disabled={!selected || saving}>
            <Link2 />
            {saving ? "Linking" : "Link Subscription"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

function CancelSubscriptionDialog({
  subscription,
  enrollments,
  otherCount,
  onClose,
}: {
  subscription: UnlinkedSubscription
  enrollments: LinkableEnrollment[]
  /** The customer's other unlinked subscriptions, which keep running. */
  otherCount: number
  onClose: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const { toast } = useToast()
  // It may be paying for one of these, so staff should look before canceling.
  const openEnrollments = enrollments.filter((enrollment) => isLikelyLink(subscription, enrollment))
  const customer = customerLabel(subscription)

  async function handleConfirm() {
    setSaving(true)
    setError(null)

    try {
      const result = await cancelUnlinkedSubscription({ subscriptionId: subscription.subscriptionId })

      if (!result.ok) {
        setError(result.message)
        return
      }

      toast({
        title: "Subscription canceled",
        description: `${customer} will not be charged for ${subscription.productName} again.`,
        variant: "success",
      })
      onClose()
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(nextOpen) => { if (!nextOpen && !saving) onClose() }}>
      <DialogContent showCloseButton={!saving} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cancel subscription?</DialogTitle>
          <DialogDescription>
            Stripe stops charging {customer} right away. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 text-sm">
          <SubscriptionSummary subscription={subscription} />
          {openEnrollments.length ? (
            <div
              role="note"
              className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200"
            >
              <p>This customer still has open enrollments. If this subscription pays for one, link it instead.</p>
              <ul className="list-disc space-y-1 pl-5">
                {openEnrollments.map((enrollment) => (
                  <li key={enrollmentKey(enrollment)}>
                    {enrollment.athleteName}, {enrollment.programName} ({enrollment.status})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="text-muted-foreground">
            Past payments are not refunded.
            {isOverdueSubscription(subscription.status)
              ? " Unpaid invoices stay open in Stripe but are no longer charged automatically. Void them there if nothing is owed."
              : ""}
          </p>
          {otherCount ? (
            <p className="text-muted-foreground">
              {otherCount === 1
                ? "This customer has 1 other unlinked subscription. It keeps running until you cancel it too."
                : `This customer has ${otherCount} other unlinked subscriptions. They keep running until you cancel them too.`}
            </p>
          ) : null}
          {error ? <p role="alert" className="text-red-600">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Keep Subscription
          </Button>
          <Button type="button" variant="destructive" disabled={saving} onClick={handleConfirm}>
            {saving ? "Canceling" : "Cancel Subscription"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function UnlinkedSubscriptions({ subscriptions, enrollments }: UnlinkedSubscriptionsData) {
  const [openId, setOpenId] = React.useState<string | null>(null)
  const [cancelId, setCancelId] = React.useState<string | null>(null)
  const open = subscriptions.find((subscription) => subscription.subscriptionId === openId)
  const canceling = subscriptions.find((subscription) => subscription.subscriptionId === cancelId)

  function actionButtons(subscription: UnlinkedSubscription, className?: string) {
    const name = `${customerLabel(subscription)}'s ${subscription.productName} subscription`

    return (
      <>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={className}
          aria-label={`Link ${name}`}
          onClick={() => setOpenId(subscription.subscriptionId)}
        >
          <Link2 />
          Link
        </Button>
        <Button
          type="button"
          size="sm"
          variant="destructive"
          className={className}
          aria-label={`Cancel ${name}`}
          onClick={() => setCancelId(subscription.subscriptionId)}
        >
          <X />
          Cancel
        </Button>
      </>
    )
  }

  return (
    <>
      <div className="grid gap-3 md:hidden">
        {subscriptions.map((subscription) => (
          <div key={subscription.subscriptionId} className="space-y-3 rounded-lg border p-3">
            <CustomerCell subscription={subscription} />
            <ProductCell subscription={subscription} />
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Amount</dt>
                <dd>{amountLabel(subscription)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Next renewal</dt>
                <dd>{renewalLabel(subscription)}</dd>
              </div>
            </dl>
            {subscription.discounted ? <Badge variant="outline">before discounts</Badge> : null}
            <div className="grid grid-cols-2 gap-2">{actionButtons(subscription, "h-10")}</div>
          </div>
        ))}
      </div>
      <div className="hidden rounded-md border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>Product</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Next Renewal</TableHead>
              <TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {subscriptions.map((subscription) => (
              <TableRow key={subscription.subscriptionId}>
                <TableCell className="whitespace-normal"><CustomerCell subscription={subscription} /></TableCell>
                <TableCell className="whitespace-normal"><ProductCell subscription={subscription} /></TableCell>
                <TableCell className="text-right">
                  {amountLabel(subscription)}
                  {subscription.discounted ? <div className="text-xs text-muted-foreground">before discounts</div> : null}
                </TableCell>
                <TableCell>{renewalLabel(subscription)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-2">{actionButtons(subscription)}</div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={Boolean(open)} onOpenChange={(nextOpen) => { if (!nextOpen) setOpenId(null) }}>
        {open ? (
          <LinkSubscriptionDialog
            key={open.subscriptionId}
            subscription={open}
            enrollments={enrollments}
            onClose={() => setOpenId(null)}
          />
        ) : null}
      </Dialog>
      {canceling ? (
        <CancelSubscriptionDialog
          key={canceling.subscriptionId}
          subscription={canceling}
          enrollments={enrollments}
          otherCount={subscriptions.filter(({ customerId }) => customerId === canceling.customerId).length - 1}
          onClose={() => setCancelId(null)}
        />
      ) : null}
    </>
  )
}
