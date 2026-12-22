import "server-only"

import { redirect } from "next/navigation"

import { getAccountSession } from "@/lib/account/auth"
import { redirectToLogin } from "@/lib/login-redirect"

export async function requireParentAccountSession() {
  const session = await getAccountSession()

  if (!session) {
    return redirectToLogin()
  }

  if (!session.isParent) {
    redirect("/account")
  }

  return session
}

export async function requireAdminOwnerAccountSession() {
  const session = await getAccountSession()

  if (!session) {
    return redirectToLogin()
  }

  if (!session.isAdmin && !session.isOwner) {
    redirect("/account")
  }

  return session
}

export async function requireCoachAccountSession() {
  const session = await getAccountSession()

  if (!session) {
    return redirectToLogin()
  }

  if (!session.isCoach) {
    redirect("/account")
  }

  return session
}

export async function requireStaffAccountSession() {
  const session = await getAccountSession()

  if (!session) {
    return redirectToLogin()
  }

  if (!session.isOwner && !session.isAdmin && !session.isCoach) {
    redirect("/account")
  }

  return session
}
