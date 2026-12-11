"use client"

import * as React from "react"

import { isLimitmasSeason } from "@/lib/limitmas"

// Polling rather than one long timeout: the season can end further away than
// setTimeout can count (about 24.8 days), and timers stall while a device sleeps.
function subscribe(onChange: () => void) {
  const timer = window.setInterval(onChange, 60_000)
  return () => window.clearInterval(timer)
}

// False on the server and while hydrating, so prerendered HTML always matches.
export function useLimitmasSeason() {
  return React.useSyncExternalStore(subscribe, isLimitmasSeason, () => false)
}
