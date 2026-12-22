"use client"

import type { LucideIcon } from "lucide-react"
import { CalendarOff, ChevronDown, LayoutDashboard } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { adminDashboardRoutes as routes } from "@/components/account/dashboard_routes"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type MenuItem = { label: string; href: string; icon: LucideIcon }

const mainItems: MenuItem[] = [
  { label: "Dashboard", href: "/account", icon: LayoutDashboard },
  { label: "Customers", href: routes.customers.href, icon: routes.customers.icon },
  { label: "Enrollments", href: routes.enrollments.href, icon: routes.enrollments.icon },
  { label: "Athletes", href: routes.athletes.href, icon: routes.athletes.icon },
  { label: "Sessions", href: routes.sessions.href, icon: routes.sessions.icon },
  { label: "Schedules", href: routes.schedules.href, icon: routes.schedules.icon },
  { label: "Billing", href: routes.billing.href, icon: routes.billing.icon },
  { label: "Reporting", href: routes.reporting.href, icon: routes.reporting.icon },
]

const moreItems: MenuItem[] = [
  { label: "Staff", href: routes.staff.href, icon: routes.staff.icon },
  { label: "Time Clock", href: routes.timeClock.href, icon: routes.timeClock.icon },
  { label: "Cheer Contract", href: routes.contract.href, icon: routes.contract.icon },
  { label: "Messages", href: routes.announcements.href, icon: routes.announcements.icon },
  { label: "Dead Weeks", href: "/account/admin/dead-weeks", icon: CalendarOff },
  { label: "Activity Log", href: routes.activity.href, icon: routes.activity.icon },
]

const tabClassName =
  "-mb-px flex h-12 items-center gap-1.5 border-b-2 px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"

function getTabClassName(active: boolean) {
  return cn(
    tabClassName,
    active
      ? "border-purple-600 text-foreground dark:border-purple-400"
      : "border-transparent text-muted-foreground hover:text-foreground"
  )
}

function MenuLinks({ items, activeHref }: { items: MenuItem[]; activeHref?: string }) {
  return items.map(({ label, href, icon: Icon }) => {
    const active = href === activeHref

    return (
      <DropdownMenuItem key={href} asChild className="min-h-9 px-2">
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className={active ? "bg-accent font-semibold" : undefined}
        >
          <Icon aria-hidden="true" />
          {label}
        </Link>
      </DropdownMenuItem>
    )
  })
}

/** Moves between admin pages. Stays under the site navbar. */
export function AdminMenu() {
  const pathname = usePathname()
  const isActive = ({ href }: MenuItem) =>
    pathname === href || (href !== "/account" && pathname.startsWith(`${href}/`))
  const activeItem = [...mainItems, ...moreItems].find(isActive)
  const activeMoreItem = moreItems.find(isActive)
  const ActiveIcon = activeItem?.icon ?? LayoutDashboard

  return (
    <nav
      aria-label="Admin"
      // The strip above the menu hides page content scrolling behind the
      // see-through navbar.
      className="sticky top-20 z-40 border-b bg-zinc-100 before:absolute before:inset-x-0 before:bottom-full before:h-20 before:bg-zinc-100 dark:bg-zinc-900 dark:before:bg-zinc-900"
    >
      <div className="lg:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Admin menu, ${activeItem?.label ?? "choose a page"}`}
            className="flex h-12 w-full items-center gap-2 px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-8"
          >
            <ActiveIcon className="size-4" aria-hidden="true" />
            {activeItem?.label ?? "Admin"}
            <span className="ml-auto flex items-center gap-1 text-muted-foreground">
              Admin menu
              <ChevronDown className="size-4" aria-hidden="true" />
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="grid grid-cols-2 gap-1">
            <MenuLinks items={[...mainItems, ...moreItems]} activeHref={activeItem?.href} />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ul className="mx-auto hidden w-full max-w-[90rem] justify-center px-4 lg:flex">
        {mainItems.map((item) => {
          const active = item === activeItem

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={getTabClassName(active)}
              >
                {item.label}
              </Link>
            </li>
          )
        })}
        <li>
          <DropdownMenu>
            <DropdownMenuTrigger className={getTabClassName(Boolean(activeMoreItem))}>
              {activeMoreItem?.label ?? "More"}
              <ChevronDown className="size-4" aria-hidden="true" />
              {activeMoreItem ? <span className="sr-only">More admin pages</span> : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <MenuLinks items={moreItems} activeHref={activeItem?.href} />
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      </ul>
    </nav>
  )
}
