import { redirect } from "next/navigation"

import { AdminDashboard } from "@/app/account/_components/admin_dashboard"
import { CoachDashboard } from "@/app/account/_components/coach_dashboard"
import { ParentDashboard } from "@/app/account/_components/parent_dashboard"
import { getAccountSession } from "@/lib/account/auth"
import { redirectToLogin } from "@/lib/login-redirect"

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await getAccountSession()

  if (!session) {
    return redirectToLogin()
  }

  // Checkout sessions opened before the family page existed return here.
  if (session.isParent && (await searchParams).checkout === "canceled") {
    redirect("/account/family?checkout=canceled")
  }

  if (session.isParent && !session.isOwner && !session.isAdmin && !session.isCoach) {
    return <ParentDashboard session={session} />
  }

  if (session.isAdmin || session.isOwner) {
    return <AdminDashboard session={session} />
  }

  if (session.isCoach) {
    return <CoachDashboard session={session} />
  }

  redirect("/login")
}
