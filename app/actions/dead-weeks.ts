"use server"

import { revalidatePath } from "next/cache"

import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  getDateKeyInTimeZone as getLocalDateKey,
  parseDateKeyParts as parseDateParts,
  shiftDateKey,
} from "@/lib/date_keys"
import { logAdminResult } from "@/lib/account/activity-log"

type ActionResult = {
  ok: boolean
  message: string
}

const deadPeriodLeadTimeDays = 1

function normalizeDateInput(value: string) {
  const normalized = value.trim()

  return parseDateParts(normalized) ? normalized : null
}

function getMinimumDeadPeriodStartDate() {
  return shiftDateKey(getLocalDateKey(), deadPeriodLeadTimeDays)
}

async function saveDeadPeriodAction({
  startsAt,
  endsAt,
}: {
  startsAt: string
  endsAt: string
}): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const normalizedStartsAt = normalizeDateInput(startsAt)
  const normalizedEndsAt = normalizeDateInput(endsAt)

  if (!normalizedStartsAt || !normalizedEndsAt) {
    return {
      ok: false,
      message: "Start and end dates are required.",
    }
  }

  if (normalizedStartsAt < getMinimumDeadPeriodStartDate()) {
    return {
      ok: false,
      message: "Start date must be after today.",
    }
  }

  if (normalizedEndsAt < normalizedStartsAt) {
    return {
      ok: false,
      message: "End date must be on or after the start date.",
    }
  }

  const supabase = createAdminClient()
  const { error } = await supabase.from("DeadPeriods").insert({
    starts_at: normalizedStartsAt,
    ends_at: normalizedEndsAt,
  })

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  revalidatePath("/account/admin/dead-weeks")
  revalidatePath("/classes/calendar")

  return {
    ok: true,
    message: "Dead week added.",
  }
}

async function deleteDeadPeriodAction(
  periodId: string
): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const normalizedPeriodId = periodId.trim()

  if (!normalizedPeriodId) {
    return {
      ok: false,
      message: "Choose a dead week before deleting.",
    }
  }

  const supabase = createAdminClient()
  const { error } = await supabase
    .from("DeadPeriods")
    .delete()
    .eq("period_id", normalizedPeriodId)

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  revalidatePath("/account/admin/dead-weeks")
  revalidatePath("/classes/calendar")

  return {
    ok: true,
    message: "Dead week deleted.",
  }
}

export async function saveDeadPeriod(...args: Parameters<typeof saveDeadPeriodAction>) {
  return logAdminResult(await saveDeadPeriodAction(...args), () => ({ action: "dead_period.created", entityType: "dead_period", summary: `Added a dead week from ${args[0].startsAt} to ${args[0].endsAt}` }))
}

export async function deleteDeadPeriod(...args: Parameters<typeof deleteDeadPeriodAction>) {
  return logAdminResult(await deleteDeadPeriodAction(...args), () => ({ action: "dead_period.deleted", entityType: "dead_period", entityId: args[0], summary: "Deleted a dead week" }))
}
