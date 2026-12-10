"use client"

import * as React from "react"
import { Pencil } from "lucide-react"
import { useRouter } from "next/navigation"

import { startCheerContractDraft } from "@/app/actions/cheer-contract"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/toast"

/** Starts a draft from the published contract, then opens the editor. */
export function EditContractButton() {
  const [starting, setStarting] = React.useState(false)
  const router = useRouter()
  const { toast } = useToast()

  async function startDraft() {
    setStarting(true)

    try {
      const result = await startCheerContractDraft()
      if (result.ok) {
        router.push("/account/admin/contract/edit")
        return
      }
      toast({ title: "Draft was not started", description: result.message, variant: "error" })
    } catch (error) {
      toast({
        title: "Draft was not started",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    }

    setStarting(false)
  }

  return (
    <Button type="button" onClick={() => void startDraft()} disabled={starting}>
      <Pencil />
      {starting ? "Opening…" : "Edit contract"}
    </Button>
  )
}
