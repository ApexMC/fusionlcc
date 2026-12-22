"use client"

import { useState } from "react"
import { CreditCard, LoaderCircle } from "lucide-react"

import { requestCheckoutUrl } from "@/components/account/parent_enrollments/helpers"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/toast"

/** Opens Stripe Checkout for one approved enrollment. */
export function CheckoutButton({ path, label, description }: { path: string; label: string; description: string }) {
  const [opening, setOpening] = useState(false)
  const { toast } = useToast()

  async function openCheckout() {
    setOpening(true)

    try {
      window.location.assign(await requestCheckoutUrl(path))
    } catch (error) {
      toast({
        title: "Unable to start payment",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
      setOpening(false)
    }
  }

  return (
    <Button type="button" disabled={opening} aria-label={`${label}: ${description}`} onClick={() => void openCheckout()}>
      {opening ? <LoaderCircle className="animate-spin" /> : <CreditCard />}
      {opening ? "Opening…" : label}
    </Button>
  )
}
