"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Mail, Plus } from "lucide-react"

import { addFamilyCredit, addFamilyNote } from "@/app/actions/family-admin"
import { sendPaymentReminder } from "@/app/actions/payment-reminders"
import { Button } from "@/components/ui/button"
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
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/toast"

type ActionResult = { ok: boolean; message: string }

function useActionToast() {
  const { toast } = useToast()
  return (title: string, result: ActionResult) =>
    toast({
      title: result.ok ? title : `${title} failed`,
      description: result.message,
      variant: result.ok ? "success" : "error",
    })
}

export function PaymentReminderButton({ parentId, disabled }: { parentId: string; disabled?: boolean }) {
  const [sending, setSending] = React.useState(false)
  const notify = useActionToast()

  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled || sending}
      onClick={async () => {
        setSending(true)
        try {
          notify("Payment reminder", await sendPaymentReminder(parentId))
        } finally {
          setSending(false)
        }
      }}
    >
      <Mail />
      {sending ? "Sending" : "Email payment reminder"}
    </Button>
  )
}

export function FamilyNoteForm({ parentId, disabled }: { parentId: string; disabled?: boolean }) {
  const [body, setBody] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const notify = useActionToast()
  const router = useRouter()

  return (
    <form
      className="space-y-2"
      onSubmit={async (event) => {
        event.preventDefault()
        setSaving(true)
        try {
          const result = await addFamilyNote(parentId, body)
          notify("Note", result)
          if (result.ok) {
            setBody("")
            router.refresh()
          }
        } finally {
          setSaving(false)
        }
      }}
    >
      <Label htmlFor="family-note" className="sr-only">New note</Label>
      <Textarea
        id="family-note"
        value={body}
        maxLength={4000}
        disabled={disabled || saving}
        placeholder="Add a staff-only note, e.g. a payment plan or a call summary"
        onChange={(event) => setBody(event.target.value)}
      />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={disabled || saving || !body.trim()}>
          <Plus />
          {saving ? "Saving" : "Add note"}
        </Button>
      </div>
    </form>
  )
}

type CreditAccount = { customerId: string; label: string }

function newRequestId() {
  return crypto.randomUUID()
}

export function FamilyCreditDialog({
  parentId,
  familyName,
  accounts,
  disabled,
}: {
  parentId: string
  familyName: string
  accounts: CreditAccount[]
  disabled?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const [amount, setAmount] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [customerId, setCustomerId] = React.useState(accounts[0]?.customerId ?? "")
  // One ID per credit submission, so a retried or double-clicked submit never
  // adds the credit twice, while two separate credits are never merged.
  const [requestId, setRequestId] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const notify = useActionToast()
  const router = useRouter()

  function updateField(update: () => void) {
    update()
    setRequestId(newRequestId())
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || !accounts.length}
        onClick={() => {
          setRequestId(newRequestId())
          setCustomerId((current) => current || accounts[0]?.customerId || "")
          setOpen(true)
        }}
      >
        <Plus />
        Add account credit
      </Button>
      <Dialog open={open} onOpenChange={(next) => !saving && setOpen(next)}>
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={async (event) => {
              event.preventDefault()
              if (saving) return
              setSaving(true)
              try {
                const result = await addFamilyCredit({ parentId, customerId, amount, reason, requestId })
                notify("Account credit", result)
                if (result.ok) {
                  setOpen(false)
                  setAmount("")
                  setReason("")
                  router.refresh()
                } else {
                  // Stripe remembers a key's outcome; let a corrected retry through.
                  setRequestId(newRequestId())
                }
              } finally {
                setSaving(false)
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>Add account credit</DialogTitle>
              <DialogDescription>
                Stripe applies credit for {familyName} to their next invoices before charging their card.
              </DialogDescription>
            </DialogHeader>
            {accounts.length > 1 ? (
              <div className="space-y-2">
                <Label htmlFor="credit-account">Billing account</Label>
                <select
                  id="credit-account"
                  className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm"
                  value={customerId}
                  onChange={(event) => updateField(() => setCustomerId(event.target.value))}
                >
                  {accounts.map((account) => (
                    <option key={account.customerId} value={account.customerId}>{account.label}</option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">Credit only applies to invoices on the account you pick.</p>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="credit-amount">Amount (USD)</Label>
              <Input
                id="credit-amount"
                inputMode="decimal"
                placeholder="25.00"
                value={amount}
                onChange={(event) => updateField(() => setAmount(event.target.value))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="credit-reason">Reason</Label>
              <Input
                id="credit-reason"
                maxLength={200}
                placeholder="Canceled class on Mar 3"
                value={reason}
                onChange={(event) => updateField(() => setReason(event.target.value))}
                required
              />
              <p className="text-xs text-muted-foreground">The family sees this in their credit history.</p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || !amount || !reason.trim() || !customerId || !requestId}>
                {saving ? "Adding" : "Add credit"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
