"use client"

import * as React from "react"
import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const TOAST_DURATION_MS = 4500

type ToastVariant = "success" | "error" | "info"

type Toast = {
  id: number
  title: string
  description?: string
  variant: ToastVariant
}

type ToastInput = Omit<Toast, "id">

const ToastContext = React.createContext<{
  toast: (input: ToastInput) => void
} | null>(null)

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([])
  const nextId = React.useRef(0)

  const dismiss = React.useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const toast = React.useCallback((input: ToastInput) => {
    const id = nextId.current++

    setToasts((current) => [
      // Errors stay on screen, so trying again must not stack up copies.
      ...current.filter(
        (item) =>
          item.variant !== "error" ||
          item.title !== input.title ||
          item.description !== input.description
      ),
      { ...input, id },
    ])

    // An error may need reading twice or copying down, so it stays until it is
    // dismissed.
    if (input.variant !== "error") {
      window.setTimeout(() => dismiss(id), TOAST_DURATION_MS)
    }
  }, [dismiss])

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {/* Above dialogs and the navbar, and still clickable while a dialog is
          open. Screen readers skip the rest of the page then, but not live
          regions. */}
      <div
        data-slot="toast-region"
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-110 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 overflow-y-auto"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role={item.variant === "error" ? "alert" : undefined}
            className={cn(
              "pointer-events-auto rounded-xl border bg-background p-3 text-sm shadow-lg",
              item.variant === "success" &&
                "border-emerald-500/30 bg-emerald-50 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-50",
              item.variant === "error" &&
                "border-red-500/30 bg-red-50 text-red-950 dark:bg-red-950 dark:text-red-50"
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 break-words">
                <p className="font-medium">{item.title}</p>
                {item.description ? (
                  <p className="mt-1 opacity-80">{item.description}</p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mt-1.5 -mr-1.5"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
              >
                <X />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = React.useContext(ToastContext)

  if (!context) {
    throw new Error("useToast must be used within ToastProvider")
  }

  return context
}
