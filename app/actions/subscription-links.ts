"use server"

import { revalidatePath } from "next/cache"

import { logAdminResult } from "@/lib/account/activity-log"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { subscriptionLinkRoleLabels, type SubscriptionLinkKind } from "@/lib/account/subscription-link"
import { linkSubscriptionToEnrollment, type LinkSubscriptionResult } from "@/lib/account/unlinked-subscriptions"

type LinkSubscriptionInput = {
  subscriptionId: string
  kind: SubscriptionLinkKind
  enrollmentId: string
}

type ActionResult =
  | { ok: false; message: string }
  | (Extract<LinkSubscriptionResult, { ok: true }> & { message: string })

async function linkSubscriptionAction(input: LinkSubscriptionInput): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const subscriptionId = String(input.subscriptionId ?? "").trim()
  const enrollmentId = String(input.enrollmentId ?? "").trim()

  if (!/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) {
    return { ok: false, message: "Choose a Stripe subscription to link." }
  }

  if (!enrollmentId || (input.kind !== "class" && input.kind !== "cheer")) {
    return { ok: false, message: "Choose an enrollment to link this subscription to." }
  }

  let result: LinkSubscriptionResult
  try {
    result = await linkSubscriptionToEnrollment({ subscriptionId, kind: input.kind, enrollmentId })
  } catch (error) {
    console.error("[linkSubscription] The subscription could not be linked.", { subscriptionId, enrollmentId, error })
    return {
      ok: false,
      message: error instanceof Error ? error.message : "The subscription could not be linked.",
    }
  }

  if (!result.ok) return result

  revalidatePath("/account", "layout")

  const message = [
    `Linked as the ${subscriptionLinkRoleLabels[result.role]}.`,
    result.complete
      ? null
      : `This enrollment still needs its ${result.role === "tuition" ? "cheer fee" : "cheer tuition"} subscription.`,
    result.parentCustomer === "failed"
      ? "The family's own Stripe customer could not be saved, so check their billing details."
      : null,
  ].filter(Boolean).join(" ")

  return { ...result, message }
}

export async function linkSubscription(...args: Parameters<typeof linkSubscriptionAction>) {
  return logAdminResult(await linkSubscriptionAction(...args), (result) => ({
    action: "billing.subscription_linked",
    entityType: args[0].kind === "cheer" ? "cheer_enrollment" : "enrollment",
    entityId: args[0].enrollmentId,
    summary: `Linked Stripe subscription ${args[0].subscriptionId} to ${args[0].kind} enrollment #${args[0].enrollmentId}${result.ok && result.role !== "class" ? ` as ${subscriptionLinkRoleLabels[result.role]}` : ""}`,
    details: {
      subscriptionId: args[0].subscriptionId,
      ...(result.ok ? { customerId: result.customerId, role: result.role, parentCustomer: result.parentCustomer } : {}),
    },
  }))
}
