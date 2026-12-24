"use server"

import { revalidatePath } from "next/cache"

import { logAdminResult } from "@/lib/account/activity-log"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { updateEnrollmentFromStripe } from "@/lib/account/outdated-enrollments"

type OutdatedEnrollmentInput = { kind: "class" | "cheer"; enrollmentId: string }

type ActionResult = { ok: boolean; message: string; status?: string }

async function updateOutdatedEnrollmentAction(input: OutdatedEnrollmentInput): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const enrollmentId = String(input.enrollmentId ?? "").trim()

  if (!enrollmentId || (input.kind !== "class" && input.kind !== "cheer")) {
    return { ok: false, message: "Choose an enrollment to update." }
  }

  try {
    const result = await updateEnrollmentFromStripe(input.kind, enrollmentId)
    if (!result.ok) return result

    revalidatePath("/account", "layout")
    return { ok: true, status: result.status, message: `Updated from Stripe. The enrollment is ${result.status === "inactive" ? "overdue" : result.status}.` }
  } catch (error) {
    console.error("[updateOutdatedEnrollment] The enrollment could not be updated from Stripe.", { kind: input.kind, enrollmentId, error })
    return { ok: false, message: "This enrollment could not be updated from Stripe. Please try again." }
  }
}

export async function updateOutdatedEnrollment(...args: Parameters<typeof updateOutdatedEnrollmentAction>) {
  return logAdminResult(await updateOutdatedEnrollmentAction(...args), (result) => ({
    action: "billing.enrollment_updated",
    entityType: args[0].kind === "cheer" ? "cheer_enrollment" : "enrollment",
    entityId: args[0].enrollmentId,
    summary: `Updated ${args[0].kind} enrollment #${args[0].enrollmentId} from Stripe (now ${result.status})`,
  }))
}
