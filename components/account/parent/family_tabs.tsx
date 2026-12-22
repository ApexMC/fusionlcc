"use client"

import type { LucideIcon } from "lucide-react"
import { CalendarDays, CreditCard, LayoutDashboard, Users } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

const tabs: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Overview", href: "/account", icon: LayoutDashboard },
  { label: "Schedule", href: "/account/calendar", icon: CalendarDays },
  { label: "Billing", href: "/account/billing", icon: CreditCard },
  { label: "Family", href: "/account/family", icon: Users },
]

/** Moves between a family's account pages. Stays under the site navbar. */
export function FamilyTabs({ isStaff }: { isStaff: boolean }) {
  const pathname = usePathname()

  // For staff who are also parents, /account is the staff dashboard.
  if (isStaff && pathname === "/account") return null

  return (
    <nav
      aria-label="Family account"
      // The strip above the tabs hides page content scrolling behind the
      // see-through navbar.
      className="sticky top-20 z-40 border-b bg-zinc-100 before:absolute before:inset-x-0 before:bottom-full before:h-20 before:bg-zinc-100 dark:bg-zinc-900 dark:before:bg-zinc-900"
    >
      <ul className="mx-auto grid w-full max-w-7xl grid-cols-4 px-2 sm:flex sm:gap-1 sm:px-8 xl:px-0">
        {tabs.map(({ label, href, icon: Icon }) => {
          const active = pathname === href

          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px flex h-12 items-center justify-center gap-2 border-b-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4",
                  active
                    ? "border-purple-600 text-foreground dark:border-purple-400"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="hidden size-4 sm:block" aria-hidden="true" />
                {isStaff && href === "/account" ? "Dashboard" : label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
