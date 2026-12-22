"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

// These were sections of one long /account page. Emails, bookmarks, and Stripe
// return links may still point at them.
const sectionPages: Record<string, string> = {
  "#schedule": "/account/calendar",
  "#billing": "/account/billing",
  "#credit-balance": "/account/billing#credit-balance",
  "#athletes": "/account/family#athletes",
  "#enrollments": "/account/family#enrollments",
  "#family-profile": "/account/family#family-profile",
}

/** Browsers never send the hash to the server, so old links are moved here. */
export function LegacySectionRedirect() {
  const router = useRouter()

  useEffect(() => {
    const page = sectionPages[window.location.hash]
    if (page) router.replace(page)
  }, [router])

  return null
}
