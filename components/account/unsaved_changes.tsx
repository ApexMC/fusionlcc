"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

type Destination = { kind: "link"; url: URL } | { kind: "back" }

const UnsavedChangesContext = React.createContext<
  ((id: string, unsaved: boolean) => void) | null
>(null)

/** The page a plain click on a link would open in this tab, if any. */
function getLinkDestination(event: MouseEvent) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !(event.target instanceof Element)
  ) {
    return null
  }

  const link = event.target.closest<HTMLAnchorElement>("a[href]")
  if (!link || link.hasAttribute("download")) return null
  if (link.target && link.target !== "_self") return null

  const url = new URL(link.href, window.location.href)
  // Calling or emailing someone leaves this page open.
  if (!["http:", "https:"].includes(url.protocol)) return null

  const isThisPage =
    url.origin === window.location.origin &&
    url.pathname === window.location.pathname &&
    url.search === window.location.search
  return isThisPage ? null : url
}

/**
 * Asks before leaving a page that has unsaved changes. The browser's own
 * warning only covers reloading or closing the tab, not links within the site
 * or the Back button, and Safari on iPad may not show it at all.
 */
export function UnsavedChangesProvider({ children }: { children: React.ReactNode }) {
  const [unsavedIds, setUnsavedIds] = React.useState<readonly string[]>([])
  const [destination, setDestination] = React.useState<Destination | null>(null)
  const router = useRouter()
  const pathname = usePathname()
  const hasUnsaved = unsavedIds.length > 0
  const hasUnsavedRef = React.useRef(false)
  // Whether the page has an extra history entry for Back to use up.
  const holdsBackRef = React.useRef(false)

  const report = React.useCallback((id: string, unsaved: boolean) => {
    setUnsavedIds((current) => {
      if (current.includes(id) === unsaved) return current
      return unsaved ? [...current, id] : current.filter((item) => item !== id)
    })
  }, [])

  const holdBack = React.useCallback(() => {
    if (holdsBackRef.current) return
    window.history.pushState(window.history.state, "", window.location.href)
    holdsBackRef.current = true
  }, [])

  // The extra entry belongs to the page it was added on.
  React.useEffect(() => {
    holdsBackRef.current = false
  }, [pathname])

  React.useEffect(() => {
    hasUnsavedRef.current = hasUnsaved
    if (!hasUnsaved) return

    const warnBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    const askBeforeLink = (event: MouseEvent) => {
      const url = getLinkDestination(event)
      if (!url) return

      event.preventDefault()
      event.stopPropagation()
      setDestination({ kind: "link", url })
    }

    holdBack()
    window.addEventListener("beforeunload", warnBeforeUnload)
    // Capture, so this runs before the link's own handler starts navigating.
    window.addEventListener("click", askBeforeLink, true)

    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload)
      window.removeEventListener("click", askBeforeLink, true)
    }
  }, [hasUnsaved, holdBack])

  React.useEffect(() => {
    const onBack = () => {
      if (!holdsBackRef.current) return
      holdsBackRef.current = false

      if (hasUnsavedRef.current) {
        setDestination({ kind: "back" })
      } else {
        // Everything was saved since, so do what Back was meant to do.
        window.history.back()
      }
    }

    window.addEventListener("popstate", onBack)
    return () => window.removeEventListener("popstate", onBack)
  }, [])

  function stay() {
    if (destination?.kind === "back") holdBack()
    setDestination(null)
  }

  function leave() {
    if (!destination) return
    setDestination(null)

    if (destination.kind === "back") {
      window.history.back()
    } else if (destination.url.origin === window.location.origin) {
      const { pathname, search, hash } = destination.url
      router.push(`${pathname}${search}${hash}`)
    } else {
      window.location.assign(destination.url)
    }
  }

  return (
    <UnsavedChangesContext.Provider value={report}>
      {children}
      <Dialog open={Boolean(destination)} onOpenChange={(open) => { if (!open) stay() }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave without saving?</DialogTitle>
            <DialogDescription>
              This page has changes that are not saved yet. They will be lost if you leave now.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="destructive" onClick={leave}>
              Leave without saving
            </Button>
            <Button type="button" onClick={stay}>
              Stay on this page
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </UnsavedChangesContext.Provider>
  )
}

/** Tells the account pages whether the calling component has unsaved changes. */
export function useUnsavedChanges(unsaved: boolean) {
  const report = React.useContext(UnsavedChangesContext)
  const id = React.useId()

  React.useEffect(() => {
    report?.(id, unsaved)
    return () => report?.(id, false)
  }, [id, report, unsaved])
}
