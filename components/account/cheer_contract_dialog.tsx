"use client"

import * as React from "react"
import { BadgeCheck, FileSignature, RefreshCw } from "lucide-react"
import { useRouter } from "next/navigation"

import { signCheerContract } from "@/app/actions/cheer-enrollments"
import { CheerContractContent } from "@/components/account/cheer_contract_content"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/ui/toast"
import type { CheerEnrollmentDisplayRecord } from "@/lib/account/types"
import type { ContractSignature, FamilyContract } from "@/lib/cheer/contracts"
import { organizationTimeZone } from "@/lib/date_keys"

function formatSignedDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: organizationTimeZone, dateStyle: "long" }).format(
    new Date(value)
  )
}

function describeSignature(signature: ContractSignature | undefined) {
  if (!signature?.signerName || !signature.signedAt) return "This contract has been signed."
  return `Signed by ${signature.signerName} on ${formatSignedDate(signature.signedAt)}.`
}

export function CheerContractDialog({
  enrollment,
  contract,
  open,
  onOpenChange,
  onSigned,
}: {
  enrollment: CheerEnrollmentDisplayRecord
  contract: FamilyContract | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSigned: (enrollmentId: string, versionId: string | null) => void
}) {
  const [signature, setSignature] = React.useState("")
  const [acknowledged, setAcknowledged] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [showSignedVersion, setShowSignedVersion] = React.useState(false)
  const scrollRef = React.useRef<HTMLDivElement>(null)
  const router = useRouter()
  const { toast } = useToast()
  const savedSignature = contract?.signatures[enrollment.enrollmentId]
  // Set when the family signed a version older than the one in use.
  const olderSignature =
    savedSignature && savedSignature.versionId !== contract?.current.versionId ? savedSignature : undefined
  const signedContent = olderSignature ? contract?.signedVersions[olderSignature.versionId] : undefined
  const changes = olderSignature
    ? (contract?.changes ?? []).filter((change) => change.versionNumber > olderSignature.versionNumber)
    : []
  const content = showSignedVersion && signedContent ? signedContent : contract?.current.content

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setSignature("")
      setAcknowledged(false)
      setError(null)
    }

    onOpenChange(nextOpen)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!contract) return

    setSubmitting(true)
    setError(null)
    const { versionId } = contract.current

    try {
      const result = await signCheerContract({
        enrollmentId: enrollment.enrollmentId,
        signature,
        versionId,
      })

      if (!result.ok) {
        setError(result.message)
        if (result.outdated) {
          // Load the new version and have the family read it from the top.
          setAcknowledged(false)
          setShowSignedVersion(false)
          scrollRef.current?.scrollTo({ top: 0 })
          router.refresh()
        }
        return
      }

      onSigned(enrollment.enrollmentId, versionId)
      toast({
        title: "Cheer contract signed",
        description: result.message,
        variant: "success",
      })
      handleOpenChange(false)
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Please try again."
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="grid h-[min(82vh,52rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:top-[calc(50%+2rem)] sm:max-w-5xl">
        <DialogHeader className="px-5 py-4 pr-12">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="text-lg">
              {content?.subtitle ?? "Cheer Contract"}
            </DialogTitle>
            {enrollment.contractSigned ? (
              <Badge className="gap-2" variant="success">
                <BadgeCheck />
                Signed
              </Badge>
            ) : null}
          </div>
          <DialogDescription>
            {enrollment.contractSigned
              ? `The contract for ${enrollment.athleteName} and ${enrollment.teamName}.`
              : `Review the complete contract for ${enrollment.athleteName} and ${enrollment.teamName}. Scroll to the acknowledgement at the bottom before signing.`}
          </DialogDescription>
        </DialogHeader>

        <div ref={scrollRef} className="overflow-y-auto border-y bg-background px-3 py-4 sm:px-5">
          {olderSignature ? (
            <div className="mx-auto mb-4 flex max-w-4xl flex-col gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between dark:text-amber-200">
              <div>
                <p className="font-medium">
                  {showSignedVersion
                    ? "You are viewing the version you signed."
                    : enrollment.contractSigned
                      ? "This contract has had minor updates since you signed it."
                      : "This contract changed since you signed it. Please review and sign it again."}
                </p>
                {!showSignedVersion && changes.length ? (
                  <>
                    <p className="mt-1">What changed:</p>
                    <ul className="list-disc pl-5">
                      {changes.map((change) => (
                        <li key={change.versionNumber} className="whitespace-pre-line">{change.summary}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
              {signedContent ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowSignedVersion((current) => !current)
                    scrollRef.current?.scrollTo({ top: 0 })
                  }}
                >
                  {showSignedVersion ? "Show the current version" : "Show the version I signed"}
                </Button>
              ) : null}
            </div>
          ) : null}
          {content ? (
            <CheerContractContent content={content} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 py-10 text-center">
              <p>The contract could not be loaded.</p>
              <Button type="button" variant="outline" onClick={() => router.refresh()}>
                <RefreshCw />
                Try again
              </Button>
            </div>
          )}
        </div>

        {enrollment.contractSigned ? (
          <div className="flex items-center justify-between gap-3 bg-muted/50 px-5 py-4">
            <p className="flex items-center gap-2 text-sm font-medium text-green-800 dark:text-green-300">
              <BadgeCheck className="size-4 shrink-0" /> {describeSignature(savedSignature)}
            </p>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Close
            </Button>
          </div>
        ) : (
          <form className="bg-muted/50 px-5 py-4" onSubmit={handleSubmit}>
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
              <div className="space-y-2">
                <Label htmlFor={`cheer-signature-${enrollment.enrollmentId}`}>
                  Parent/Guardian signature
                </Label>
                <Input
                  id={`cheer-signature-${enrollment.enrollmentId}`}
                  name="signature"
                  autoComplete="name"
                  value={signature}
                  onChange={(event) => setSignature(event.target.value)}
                  placeholder="Type your full name"
                  disabled={submitting}
                  className="h-10 bg-background"
                />
                <p className="text-xs text-muted-foreground">
                  Type your full name exactly as it appears on your account.
                </p>
              </div>
              <Button
                type="submit"
                disabled={!content || showSignedVersion || !signature.trim() || !acknowledged || submitting}
                className="lg:mb-6"
              >
                <FileSignature />
                {submitting ? "Signing" : "Sign contract"}
              </Button>
            </div>
            <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(event) => setAcknowledged(event.target.checked)}
                disabled={submitting}
                className="mt-1 size-4 rounded border-input accent-green-800"
              />
              <span>
                I have read this contract and agree to the Contract
                Acknowledgement above. I understand that typing my name and
                selecting Sign contract constitutes my electronic signature.
              </span>
            </label>
            {error ? (
              <p className="mt-3 text-sm font-medium text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
