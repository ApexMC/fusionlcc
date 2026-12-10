import { redirect } from "next/navigation"

import { AdminDashboard } from "@/app/account/_components/admin_dashboard"
import { CoachDashboard } from "@/app/account/_components/coach_dashboard"
import { ParentDashboard } from "@/app/account/_components/parent_dashboard"
import { getAccountSession } from "@/lib/account/auth"

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await getAccountSession()

  if (!session) {
    redirect("/login")
  }

  if (session.isParent && !session.isOwner && !session.isAdmin && !session.isCoach) {
    const query = await searchParams
    return <ParentDashboard session={session} checkoutCanceled={query.checkout === "canceled"} />
  }

  if (session.isAdmin || session.isOwner) {
    return <AdminDashboard session={session} />
  }

  if (session.isCoach) {
    return <CoachDashboard session={session} />
  }

  redirect("/login")
}
