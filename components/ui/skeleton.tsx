import type * as React from "react"

import { cn } from "@/lib/utils"

/**
 * A placeholder block sized to the content it stands in for. It is hidden from
 * assistive tech; pair it with a `role="status"` label (see `LoadingRegion`).
 * The pulse stops when the visitor asks for reduced motion.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-md bg-foreground/10 motion-reduce:animate-none dark:bg-foreground/15",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
