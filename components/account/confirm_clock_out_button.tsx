"use client"

import * as React from "react"
import { Check } from "lucide-react"
import { useRouter } from "next/navigation"

import { confirmAutoClockOut } from "@/app/actions/time-clock"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/toast"

/** Accepts the estimated clock-out time on a punch that was closed overnight. */
export function ConfirmClockOutButton({
  entryId,
  label = "Confirm time",
  disabled = false,
}: {
  entryId: string
  label?: string
  disabled?: boolean
}) {
  const [saving, setSaving] = React.useState(false)
  const router = useRouter()
  const { toast } = useToast()

  async function handleConfirm() {
    setSaving(true)

    try {
      const result = await confirmAutoClockOut({ entryId })

      toast({
        title: result.ok ? "Time confirmed" : "Time not confirmed",
        description: result.message,
        variant: result.ok ? "success" : "error",
      })
      router.refresh()
    } catch (error) {
      toast({
        title: "Time not confirmed",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      disabled={disabled || saving}
      onClick={handleConfirm}
    >
      <Check />
      {saving ? "Saving" : label}
    </Button>
  )
}
