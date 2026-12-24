import {
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileSignature,
  History,
  Megaphone,
  UserRoundCog,
  UserRound,
  Users,
} from "lucide-react"

import type { DashboardNavItem } from "@/components/account/dashboard_navigation"

export const adminDashboardRoutes = {
  customers: {
    title: "Customers",
    description: "See who is paid up, who owes, and every family's enrollments.",
    href: "/account/admin/customers",
    icon: UserRound,
  },
  athletes: {
    title: "Athletes",
    description: "Monitor seasonal attendance, absence allowances, and athlete history.",
    href: "/account/admin/athletes",
    icon: Users,
  },
  staff: {
    title: "Staff",
    description: "View coach accounts and create accounts for staff members.",
    href: "/account/admin/staff",
    icon: UserRoundCog,
  },
  enrollments: {
    title: "Enrollments",
    description: "Approve, deny, and manage athlete enrollment requests.",
    href: "/account/admin/enrollments",
    icon: Users,
  },
  billing: {
    title: "Billing",
    description: "Maintain billing setup, program type, and Stripe pricing.",
    href: "/account/admin/billing",
    icon: CreditCard,
  },
  contract: {
    title: "Cheer Contract",
    description: "View and edit the season contract, and see which families have signed it.",
    href: "/account/admin/contract",
    icon: FileSignature,
  },
  schedules: {
    title: "Schedules",
    description: "Manage class and cheer practice times and who coaches them.",
    href: "/account/admin/schedules",
    icon: CalendarDays,
  },
  sessions: {
    title: "Sessions",
    description: "Review class sessions and cheer practice sessions.",
    href: "/account/admin/sessions",
    icon: ClipboardCheck,
  },
  timeClock: {
    title: "Staff Time Clock",
    description:
      "Review coach time entries, pending approvals, and pay-period totals.",
    href: "/account/admin/time-clock",
    icon: Clock,
  },
  reporting: {
    title: "Reporting",
    description:
      "Audit subscriptions, export financial and operational data, and review enrollment analytics.",
    href: "/account/admin/reporting",
    icon: BarChart3,
  },
  announcements: {
    title: "Announcements & Messages",
    description: "Manage the site-wide banner and email families by class, team, or payment status.",
    href: "/account/admin/announcements",
    icon: Megaphone,
  },
  activity: {
    title: "Activity Log",
    description: "See who approved, changed, refunded, or messaged what, and when.",
    href: "/account/admin/activity",
    icon: History,
  },
} satisfies Record<string, DashboardNavItem>

export const coachDashboardRoutes = {
  sessions: {
    title: "Sessions",
    description: "Review class sessions and attendance for coaching work.",
    href: "/account/coach/sessions",
    icon: ClipboardCheck,
  },
  timeClock: {
    title: "Time Clock",
    description: "Clock in and out for coaching shifts.",
    href: "/account/time-clock",
    icon: Clock,
  },
} satisfies Record<string, DashboardNavItem>
