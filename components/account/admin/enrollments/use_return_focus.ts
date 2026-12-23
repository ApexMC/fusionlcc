"use client"

import * as React from "react"

/**
 * `DialogContent` props that give focus back to whatever opened the dialog.
 * Radix only does this for a dialog with its own trigger, so one opened from
 * a menu would otherwise drop keyboard users at the top of the page.
 */
export function useReturnFocus() {
  const openerRef = React.useRef<Element | null>(null)

  const onOpenAutoFocus = React.useCallback(() => {
    openerRef.current = document.activeElement
  }, [])
  const onCloseAutoFocus = React.useCallback((event: Event) => {
    const opener = openerRef.current

    if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) {
      event.preventDefault()
      opener.focus()
    }
  }, [])

  return { onOpenAutoFocus, onCloseAutoFocus }
}
