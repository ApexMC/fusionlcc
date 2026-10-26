"use client"

import { useState, useTransition, type FormEvent } from "react"
import { UserRoundPlus } from "lucide-react"

import { createAuthorizedAccount, revokeAuthorizedAccount } from "@/app/actions/authorized-accounts"
import type { AuthorizedAccount } from "@/lib/account/authorized-accounts"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/ui/toast"
import { formatPhoneNumber } from "@/functions/shared_functions"

export function AuthorizedAccounts({ accounts, canManage = true }: { accounts: AuthorizedAccount[]; canManage?: boolean }) {
  const [open, setOpen] = useState(false)
  const [accountToRevoke, setAccountToRevoke] = useState<AuthorizedAccount | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const { toast } = useToast()

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !canManage) return
    const form = event.currentTarget
    const fields = new FormData(form)
    setError(null)
    startTransition(async () => {
      try {
        const result = await createAuthorizedAccount({
          firstName: fields.get("firstName")?.toString() ?? "",
          lastName: fields.get("lastName")?.toString() ?? "",
          email: fields.get("email")?.toString() ?? "",
          phone: fields.get("phone")?.toString() ?? "",
          password: fields.get("password")?.toString() ?? "",
        })
        if (!result.ok) { setError(result.message); return }
        form.reset()
        setOpen(false)
        toast({ title: "Authorized account created", description: result.message, variant: "success" })
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Please try again.")
      }
    })
  }

  function handleRevoke() {
    if (!accountToRevoke || pending || !canManage) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await revokeAuthorizedAccount(accountToRevoke.accountId)
        if (!result.ok) { setError(result.message); return }
        setAccountToRevoke(null)
        toast({ title: "Family access removed", description: result.message, variant: "success" })
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Please try again.")
      }
    })
  }

  return (
    <section id="authorized-accounts" className="scroll-mt-24 space-y-4 border-t pt-6" aria-labelledby="authorized-accounts-heading">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 id="authorized-accounts-heading" className="font-semibold">Authorized accounts</h3>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Give another parent or guardian their own sign-in with full access to your family profile,
            athletes, enrollments, schedule, and billing, including saved payment methods.
            {canManage ? " Only you can add or remove authorized accounts." : " The primary account owner manages authorized accounts."}
          </p>
        </div>
        {canManage ? <Dialog open={open} onOpenChange={value => { if (!pending) { setOpen(value); setError(null) } }}>
          <DialogTrigger asChild>
            <Button variant="outline" disabled={pending}><UserRoundPlus />Add authorized account</Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
            <form onSubmit={handleCreate}>
              <DialogHeader>
                <DialogTitle>Add authorized account</DialogTitle>
                <DialogDescription>
                  Use a separate email address. Share the email and initial password with this person;
                  they can change their password using the reset password link on the sign-in page.
                </DialogDescription>
              </DialogHeader>
              <fieldset disabled={pending} className="my-6 grid gap-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2"><Label htmlFor="authorized-first-name">First name</Label><Input id="authorized-first-name" name="firstName" autoComplete="off" required /></div>
                  <div className="space-y-2"><Label htmlFor="authorized-last-name">Last name</Label><Input id="authorized-last-name" name="lastName" autoComplete="off" required /></div>
                </div>
                <div className="space-y-2"><Label htmlFor="authorized-email">Email</Label><Input id="authorized-email" name="email" type="email" autoComplete="off" required /></div>
                <div className="space-y-2"><Label htmlFor="authorized-phone">Phone (optional)</Label><Input id="authorized-phone" name="phone" type="tel" autoComplete="off" /></div>
                <div className="space-y-2"><Label htmlFor="authorized-password">Initial password</Label><Input id="authorized-password" name="password" type="password" autoComplete="new-password" minLength={8} required /></div>
              </fieldset>
              {error ? <p role="alert" className="mb-4 text-sm text-red-600">{error}</p> : null}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create account"}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog> : null}
      </div>
      {accounts.length ? <ul className="divide-y rounded-lg border">
        {accounts.map(account => <li key={account.accountId} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0 space-y-1">
            <p className="break-words font-medium">{account.name}</p>
            <p className="break-all text-sm text-muted-foreground">{account.email ?? "Email not provided"}</p>
            {account.phone ? <p className="text-sm text-muted-foreground">{formatPhoneNumber(account.phone)}</p> : null}
          </div>
          {canManage ? <Button variant="outline" disabled={pending} onClick={() => { setAccountToRevoke(account); setError(null) }} aria-label={`Remove ${account.name}'s family access`}>Remove access</Button> : null}
        </li>)}
      </ul> : <p className="text-sm text-muted-foreground">No authorized accounts have been added yet.</p>}
      {canManage ? <Dialog open={Boolean(accountToRevoke)} onOpenChange={value => { if (!value && !pending) { setAccountToRevoke(null); setError(null) } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove family access?</DialogTitle>
            <DialogDescription>{accountToRevoke?.name} will lose access to your family’s data and billing. Their own sign-in account will remain.</DialogDescription>
          </DialogHeader>
          {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setAccountToRevoke(null)}>Cancel</Button>
            <Button variant="destructive" disabled={pending} onClick={handleRevoke}>{pending ? "Removing…" : "Remove access"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog> : null}
    </section>
  )
}
