"use client"

import { useState, type FormEvent } from "react"
import { Archive, ArchiveRestore, MailPlus, Trash2, UserRoundPlus } from "lucide-react"
import { useRouter } from "next/navigation"

import {
  createStaffAccount,
  deleteCoachAccount,
  resendStaffInvite,
  setCoachArchived,
} from "@/app/actions/staff"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useToast } from "@/components/ui/toast"
import { formatPhoneNumber } from "@/functions/shared_functions"
import type { CoachAccount } from "@/lib/account/staff"
import { cn } from "@/lib/utils"

type PendingAction = { userId: string; kind: "archive" | "restore" | "resend" }

function StatusBadge({ account }: { account: CoachAccount }) {
  if (account.archived) return <Badge variant="secondary">Archived</Badge>
  if (account.invitePending) return <Badge variant="warning">Invite pending</Badge>
  return <Badge variant="outline">Coach</Badge>
}

/** Lets a long email wrap before the "@" instead of in the middle of a word. */
function BreakableEmail({ email }: { email: string }) {
  const at = email.lastIndexOf("@")
  if (at < 1) return email
  return <>{email.slice(0, at)}<wbr />{email.slice(at)}</>
}

export function StaffManager({ accounts }: { accounts: CoachAccount[] }) {
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [usePassword, setUsePassword] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [accountToDelete, setAccountToDelete] = useState<CoachAccount | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const router = useRouter()
  const { toast } = useToast()

  const archivedCount = accounts.filter((account) => account.archived).length
  const visibleAccounts = showArchived ? accounts : accounts.filter((account) => !account.archived)

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setIsCreating(true)
    setError(null)

    try {
      const result = await createStaffAccount({
        firstName: values.get("firstName")?.toString() ?? "",
        lastName: values.get("lastName")?.toString() ?? "",
        email: values.get("email")?.toString() ?? "",
        phone: values.get("phone")?.toString() ?? "",
        password: usePassword ? values.get("password")?.toString() ?? "" : "",
      })

      if (!result.ok) {
        setError(result.message)
        router.refresh()
        return
      }

      form.reset()
      toast({ title: usePassword ? "Staff account created" : "Invite sent", description: result.message, variant: "success" })
      router.refresh()
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Please try again.")
    } finally {
      setIsCreating(false)
    }
  }

  async function runAccountAction(account: CoachAccount, kind: PendingAction["kind"]) {
    if (pending) return
    setPending({ userId: account.userId, kind })

    try {
      const result =
        kind === "resend"
          ? await resendStaffInvite(account.userId)
          : await setCoachArchived(account.userId, kind === "archive")

      toast({
        title: result.ok
          ? kind === "resend" ? "Invite resent" : kind === "archive" ? "Coach archived" : "Coach restored"
          : "Something went wrong",
        description: result.message,
        variant: result.ok ? "success" : "error",
      })
      if (result.ok) router.refresh()
    } catch (caughtError) {
      toast({
        title: "Something went wrong",
        description: caughtError instanceof Error ? caughtError.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setPending(null)
    }
  }

  async function handleDelete() {
    if (!accountToDelete || isDeleting) return

    setIsDeleting(true)
    setDeleteError(null)

    try {
      const result = await deleteCoachAccount(accountToDelete.userId)

      if (!result.ok) {
        setDeleteError(result.message)
        return
      }

      setAccountToDelete(null)
      toast({ title: "Coach account deleted", description: result.message, variant: "success" })
      router.refresh()
    } catch (caughtError) {
      setDeleteError(caughtError instanceof Error ? caughtError.message : "Please try again.")
    } finally {
      setIsDeleting(false)
    }
  }

  const isPending = (account: CoachAccount, kind: PendingAction["kind"]) =>
    pending?.userId === account.userId && pending.kind === kind

  function renderActions(account: CoachAccount, className?: string) {
    return (
      <div className={cn("flex flex-wrap gap-2", className)}>
        {!account.archived && account.invitePending && account.email ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!account.canDelete || Boolean(pending)}
            onClick={() => runAccountAction(account, "resend")}
          >
            <MailPlus />
            {isPending(account, "resend") ? "Sending…" : "Resend invite"}
          </Button>
        ) : null}
        {account.archived ? (
          <>
            {account.email ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!account.canDelete || Boolean(pending)}
                onClick={() => runAccountAction(account, "restore")}
              >
                <ArchiveRestore />
                {isPending(account, "restore") ? "Restoring…" : "Restore"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={!account.canDelete || isDeleting}
              aria-label={`Delete ${account.name}'s account`}
              onClick={() => {
                setDeleteError(null)
                setAccountToDelete(account)
              }}
            >
              <Trash2 />
              Delete
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!account.canDelete || Boolean(pending)}
            title={!account.canDelete ? "Owner/admin accounts and your own account cannot be archived here." : undefined}
            onClick={() => runAccountAction(account, "archive")}
          >
            <Archive />
            {isPending(account, "archive") ? "Archiving…" : "Archive"}
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <Card className="bg-white dark:bg-black">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserRoundPlus className="size-5" />
            Add a coach
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {usePassword
              ? "The account can sign in right away. Share the initial password with the coach yourself."
              : "We email the coach a one-time link to choose their own password. They get coach access when they sign in."}
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <fieldset disabled={isCreating} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
                <div className="grid gap-2">
                  <Label htmlFor="staff-first-name">First name</Label>
                  <Input id="staff-first-name" name="firstName" autoComplete="off" required />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="staff-last-name">Last name</Label>
                  <Input id="staff-last-name" name="lastName" autoComplete="off" required />
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="staff-email">Email</Label>
                <Input id="staff-email" name="email" type="email" autoComplete="off" required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="staff-phone">Phone (optional)</Label>
                <Input id="staff-phone" name="phone" type="tel" autoComplete="off" />
              </div>
              <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={usePassword}
                  onChange={(event) => setUsePassword(event.target.checked)}
                />
                Set an initial password instead of emailing an invite
              </label>
              {usePassword ? (
                <div className="grid gap-2">
                  <Label htmlFor="staff-password">Initial password</Label>
                  <Input
                    id="staff-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    aria-describedby="staff-password-help"
                    required
                  />
                  <p id="staff-password-help" className="text-xs text-muted-foreground">
                    Use at least 8 characters. Staff can change it with the reset link on the sign-in page.
                  </p>
                </div>
              ) : null}
              {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
              <Button type="submit" disabled={isCreating} className="w-full">
                {isCreating
                  ? usePassword ? "Creating account…" : "Sending invite…"
                  : usePassword ? "Create staff account" : "Send invite"}
              </Button>
            </fieldset>
          </form>
        </CardContent>
      </Card>

      <Card className="min-w-0 bg-white dark:bg-black">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>Coach accounts</CardTitle>
          <div className="flex items-center gap-2">
            {archivedCount ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowArchived((value) => !value)}>
                {showArchived ? "Hide archived" : `Show archived (${archivedCount})`}
              </Button>
            ) : null}
            <Badge variant="outline">{(accounts.length - archivedCount).toLocaleString()} active</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {visibleAccounts.length ? (
            <>
            <ul className="divide-y rounded-md border xl:hidden" aria-label="Coach accounts">
              {visibleAccounts.map((account) => (
                <li
                  key={account.userId}
                  className={cn(
                    "flex items-center gap-3 p-3",
                    account.archived && "text-muted-foreground"
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {account.name}
                      <StatusBadge account={account} />
                    </div>
                    <div className="text-sm break-words text-muted-foreground">
                      {account.email ? <p><BreakableEmail email={account.email} /></p> : null}
                      {account.phone ? <p>{formatPhoneNumber(account.phone)}</p> : null}
                      {!account.email && !account.phone ? <p>No contact details</p> : null}
                    </div>
                  </div>
                  {renderActions(account, "shrink-0 flex-col sm:flex-row")}
                </li>
              ))}
            </ul>
            <div className="hidden xl:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleAccounts.map((account) => (
                  <TableRow key={account.userId} className={account.archived ? "text-muted-foreground" : undefined}>
                    <TableCell className="font-medium">{account.name}</TableCell>
                    <TableCell>{account.email ?? "—"}</TableCell>
                    <TableCell>{account.phone ? formatPhoneNumber(account.phone) : "—"}</TableCell>
                    <TableCell><StatusBadge account={account} /></TableCell>
                    <TableCell>
                      {renderActions(account, "justify-end")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
            </>
          ) : (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              {accounts.length ? "Every coach account is archived." : "No coach accounts yet. Invite a coach to get started."}
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Archived coaches cannot sign in, but their attendance and time-clock history stays. Only archived accounts can be deleted.
          </p>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(accountToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setAccountToDelete(null)
            setDeleteError(null)
          }
        }}
      >
        <DialogContent showCloseButton={!isDeleting}>
          <DialogHeader>
            <DialogTitle>Permanently delete this coach?</DialogTitle>
            <DialogDescription>
              This permanently deletes the sign-in account for {accountToDelete?.name}
              {accountToDelete?.email ? ` (${accountToDelete.email})` : ""}. Associated account
              data may also be removed. This cannot be undone. Archiving already stops them from signing in.
            </DialogDescription>
          </DialogHeader>
          {deleteError ? <p role="alert" className="text-sm text-destructive">{deleteError}</p> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => {
                setAccountToDelete(null)
                setDeleteError(null)
              }}
            >
              Keep archived
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting || !accountToDelete}
              onClick={handleDelete}
            >
              {isDeleting ? "Deleting account…" : "Delete permanently"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
