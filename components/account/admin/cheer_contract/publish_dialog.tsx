"use client"

import * as React from "react"
import Link from "next/link"

import { GrowingTextarea } from "@/components/account/admin/cheer_contract/editor_fields"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { contractLimits } from "@/lib/cheer/contract-content"
import { cn } from "@/lib/utils"

function ChoiceCard({
  checked,
  title,
  children,
  onSelect,
}: {
  checked: boolean
  title: string
  children: React.ReactNode
  onSelect: () => void
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg border p-3",
        checked && "border-primary bg-muted/50"
      )}
    >
      <input
        type="radio"
        name="contract-signatures"
        checked={checked}
        onChange={onSelect}
        className="mt-1 size-4 accent-green-800"
      />
      <span>
        <span className="block font-medium">{title}</span>
        <span className="mt-0.5 block text-muted-foreground">{children}</span>
      </span>
    </label>
  )
}

export function PublishContractDialog({
  open,
  versionNumber,
  signedCount,
  issues,
  publishing,
  onOpenChange,
  onPublish,
}: {
  open: boolean
  versionNumber: number
  signedCount: number
  /** What must be filled in first; publishing is blocked until it is empty. */
  issues: string[]
  publishing: boolean
  onOpenChange: (open: boolean) => void
  onPublish: (options: { requiresSignature: boolean; changeSummary: string }) => void
}) {
  const [requiresSignature, setRequiresSignature] = React.useState<boolean | null>(null)
  const [changeSummary, setChangeSummary] = React.useState("")
  const enrollments = `${signedCount.toLocaleString()} signed ${signedCount === 1 ? "enrollment" : "enrollments"}`
  const ready = requiresSignature !== null && (!requiresSignature || Boolean(changeSummary.trim()))

  return (
    <Dialog open={open} onOpenChange={(next) => !publishing && onOpenChange(next)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Publish version {versionNumber}?</DialogTitle>
          <DialogDescription>
            {issues.length
              ? "Finish these parts of the contract first."
              : "Families see this version right away. Published versions cannot be edited, but you can always publish another."}
          </DialogDescription>
        </DialogHeader>

        {issues.length ? (
          <>
            <ul className="list-disc space-y-1 pl-5">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
            <DialogFooter>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Back to editing
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault()
              if (requiresSignature !== null && ready) onPublish({ requiresSignature, changeSummary })
            }}
          >
            <fieldset className="space-y-2" disabled={publishing}>
              <legend className="mb-2 font-medium">Do families need to sign again?</legend>
              <ChoiceCard
                title="No, this is a minor fix"
                checked={requiresSignature === false}
                onSelect={() => setRequiresSignature(false)}
              >
                For typos or small clarifications. Existing signatures stay valid.
              </ChoiceCard>
              <ChoiceCard
                title="Yes, ask for new signatures"
                checked={requiresSignature === true}
                onSelect={() => setRequiresSignature(true)}
              >
                For changes to costs, policies, or commitments. {enrollments} will need to sign again.
                Payments already set up continue, but new checkouts wait for a signature.
              </ChoiceCard>
            </fieldset>

            <div className="space-y-1.5">
              <Label htmlFor="contract-change-summary">
                What changed?{requiresSignature ? "" : " (optional)"}
              </Label>
              <GrowingTextarea
                id="contract-change-summary"
                value={changeSummary}
                maxLength={contractLimits.changeSummary}
                disabled={publishing}
                placeholder="Example: Elite tuition is now $115 and the Royal date moved to 1/30."
                onChange={(event) => setChangeSummary(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">Shown to families who signed an earlier version.</p>
            </div>

            <p className="rounded-lg border bg-muted/40 p-3 text-xs leading-5 text-muted-foreground">
              Prices in the contract are text only. If tuition or fees changed, also update the Stripe prices on the{" "}
              <Link href="/account/admin/billing" className="font-medium text-foreground underline">
                Billing page
              </Link>
              .
            </p>

            <DialogFooter>
              <Button type="button" variant="outline" disabled={publishing} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!ready || publishing}>
                {publishing ? "Publishing…" : "Publish"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
