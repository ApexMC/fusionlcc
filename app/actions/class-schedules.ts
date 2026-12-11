"use server"

import { revalidatePath } from "next/cache"

import { logActivity } from "@/lib/account/activity-log"
import { isMissingColumnError } from "@/lib/account/schema-errors"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { getClassFamilyEmails } from "@/lib/account/family-audiences"
import { sendBulkFamilyEmail } from "@/lib/contact/email"
import { normalizeLocalTime } from "@/lib/local_time"
import { createAdminClient } from "@/lib/supabase/admin"
import { getAccountUrl } from "@/lib/site_url"

type ActionResult = {
  ok: boolean
  message: string
  emailedParentCount?: number
  warning?: string
}

const dayOfWeeks = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const

type DayOfWeek = (typeof dayOfWeeks)[number]

function isDayOfWeek(value: string): value is DayOfWeek {
  return dayOfWeeks.includes(value as DayOfWeek)
}

function toDayNumber(dayOfWeek: DayOfWeek, sample: number) {
  if (dayOfWeek === "sunday") {
    return sample === 0 ? 0 : 7
  }

  return dayOfWeeks.indexOf(dayOfWeek) + 1
}

async function getDayStorageSample(scheduleId: string | null | undefined) {
  const supabase = createAdminClient()
  let query = supabase.from("ClassSchedules").select("day_of_week").limit(1)

  if (scheduleId) {
    query = query.eq("schedule_id", scheduleId)
  }

  const { data, error } = await query.maybeSingle()

  if (error) {
    return null
  }

  return data?.day_of_week ?? null
}

function formatSeason(value: string | null | undefined) {
  const normalized = String(value ?? "").trim().toLowerCase()

  if (!normalized) {
    return "Selected"
  }

  return normalized.charAt(0).toUpperCase() + normalized.slice(1)
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown email error."
}

function buildScheduleSeasonChangeMessage(seasonName: string | null) {
  return [
    "Hello,",
    "",
    `The ${formatSeason(
      seasonName
    )} class schedule is now active for Limitless Cheer and Gymnastics.`,
    "",
    "Please sign in to your parent account and update each athlete's enrollment schedule for the new season.",
    `Account dashboard: ${getAccountUrl()}`,
    "",
    "Please contact us if you have any questions.",
  ].join("\n")
}

function revalidateClassSchedulePaths() {
  revalidatePath("/account")
  revalidatePath("/classes")
  revalidatePath("/classes/calendar")
  revalidatePath("/classes/[className]/schedule", "page")
  revalidatePath("/classes/[className]/register", "page")
  revalidatePath("/api/class-schedules")
}

async function getScheduleSeason(seasonId: string) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("ScheduleSeasons")
    .select("season_id,season")
    .eq("season_id", seasonId)
    .maybeSingle()

  if (error) {
    return {
      ok: false as const,
      message: error.message,
      season: null,
    }
  }

  if (!data) {
    return {
      ok: false as const,
      message: "Choose a valid schedule season.",
      season: null,
    }
  }

  return {
    ok: true as const,
    message: "",
    season: {
      seasonId: String(data.season_id),
      season: typeof data.season === "string" ? data.season : null,
    },
  }
}

async function sendScheduleSeasonChangeNotice(
  seasonName: string | null,
  parentEmails: string[]
): Promise<ActionResult> {
  if (!parentEmails.length) {
    const message = "No families with a class enrollment have an email address, so no one was emailed."
    return { ok: true, message, emailedParentCount: 0, warning: message }
  }

  const total = parentEmails.length
  const { sent, error } = await sendBulkFamilyEmail({
    recipients: parentEmails,
    subject: `LCC Schedule Season Changed: ${formatSeason(
      seasonName
    )} now active`,
    message: buildScheduleSeasonChangeMessage(seasonName),
  })

  if (error) {
    console.error("Season change email failed", error)
    return {
      ok: false,
      message: `${sent} of ${total} parents were emailed before the mail server failed: ${getErrorMessage(error)}`,
      emailedParentCount: sent,
    }
  }

  return {
    ok: true,
    message: `Emailed ${total} enrolled parent${
      total === 1 ? "" : "s"
    } to update enrollment schedules.`,
    emailedParentCount: total,
  }
}

/**
 * Puts the season flags back as they were before a failed switch, so families
 * are not left without a schedule and staff can try again from the same page.
 */
async function undoSeasonSwitch({
  seasonId,
  previousSeasonIds,
  reason,
}: {
  seasonId: string
  previousSeasonIds: string[]
  reason: string
}): Promise<ActionResult> {
  console.error("Schedule season switch failed", { seasonId, reason })

  const supabase = createAdminClient()
  let { error } = previousSeasonIds.includes(seasonId)
    ? { error: null }
    : await supabase
        .from("ScheduleSeasons")
        .update({ is_active: false })
        .eq("season_id", seasonId)

  if (!error && previousSeasonIds.length) {
    ;({ error } = await supabase
      .from("ScheduleSeasons")
      .update({ is_active: true })
      .in("season_id", previousSeasonIds))
  }

  revalidateClassSchedulePaths()

  if (error) {
    console.error("The previous schedule season could not be restored", error)
    return {
      ok: false,
      message: `The switch failed and the previous season could not be turned back on. Reload this page and make sure a season is active, or families may not be able to register. Reason: ${reason}`,
    }
  }

  return {
    ok: false,
    message: `The switch did not finish, so the previous season was kept and no parents were emailed. Please try again. Reason: ${reason}`,
  }
}

export async function activateScheduleSeason(
  seasonId: string
): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  const normalizedSeasonId = seasonId.trim()

  if (!normalizedSeasonId) {
    return {
      ok: false,
      message: "Choose a schedule season before activating it.",
    }
  }

  const scheduleSeason = await getScheduleSeason(normalizedSeasonId)

  if (!scheduleSeason.ok) {
    return {
      ok: false,
      message: scheduleSeason.message,
    }
  }

  const supabase = createAdminClient()
  const { data: previousSeasons, error: previousError } = await supabase
    .from("ScheduleSeasons")
    .select("season_id")
    .eq("is_active", true)

  if (previousError) {
    return {
      ok: false,
      message: previousError.message,
    }
  }

  // Read the families before anything changes: the switch may update their
  // enrollments, and if the list cannot be loaded it is still safe to retry.
  let parentEmails: string[]
  try {
    parentEmails = await getClassFamilyEmails()
  } catch (error) {
    return {
      ok: false,
      message: `The season was not changed because the list of enrolled parents could not be loaded. Please try again. Reason: ${
        error instanceof Error ? error.message : "Unknown error."
      }`,
    }
  }

  const undo = (reason: string) =>
    undoSeasonSwitch({
      seasonId: normalizedSeasonId,
      previousSeasonIds: (previousSeasons ?? []).map((season) => String(season.season_id)),
      reason,
    })
  const { error: deactivateError } = await supabase
    .from("ScheduleSeasons")
    .update({ is_active: false })
    .neq("season_id", normalizedSeasonId)

  if (deactivateError) {
    return undo(deactivateError.message)
  }

  const { error } = await supabase
    .from("ScheduleSeasons")
    .update({ is_active: true })
    .eq("season_id", normalizedSeasonId)

  if (error) {
    return undo(error.message)
  }

  const { error: rpcError } = await supabase.rpc(
    "switch_schedule_season",
    {
      p_season_id: normalizedSeasonId,
      p_days_to_generate: 30,
    }
  )

  if (rpcError) {
    // Return the reason instead of throwing: thrown action errors are redacted
    // in production and the admin would only see a generic failure.
    return undo(rpcError.message)
  }

  const noticeResult = await sendScheduleSeasonChangeNotice(
    scheduleSeason.season.season,
    parentEmails
  )

  revalidateClassSchedulePaths()

  const activationMessage = `${formatSeason(
    scheduleSeason.season.season
  )} schedule activated.`

  if (!noticeResult.ok) {
    return {
      ok: true,
      message: `${activationMessage} Not every parent was notified: ${noticeResult.message}`,
      emailedParentCount: noticeResult.emailedParentCount ?? 0,
      warning: noticeResult.message,
    }
  }

  return {
    ok: true,
    message: `${activationMessage} ${noticeResult.message}`,
    emailedParentCount: noticeResult.emailedParentCount,
    warning: noticeResult.warning,
  }
}

export async function saveClassSchedule({
  scheduleId,
  classId,
  seasonId,
  dayOfWeek,
  startTime,
  endTime,
  isActive,
  capacity,
}: {
  scheduleId?: string | null
  classId: string
  seasonId: string
  dayOfWeek: string
  startTime: string
  endTime: string
  isActive: boolean
  /** Maximum enrolled athletes; empty for no limit. */
  capacity?: string | number | null
}): Promise<ActionResult> {
  const actor = requireAdminSession(await getAccountSession())
  const capacityText = capacity === null || capacity === undefined ? "" : String(capacity).trim()
  const normalizedCapacity = capacityText ? Number(capacityText) : null

  if (normalizedCapacity !== null && (!Number.isInteger(normalizedCapacity) || normalizedCapacity < 1 || normalizedCapacity > 500)) {
    return {
      ok: false,
      message: "Capacity must be a whole number from 1 to 500, or empty for no limit.",
    }
  }

  const normalizedDay = dayOfWeek.trim().toLowerCase()
  const normalizedStartTime = normalizeLocalTime(startTime)
  const normalizedEndTime = normalizeLocalTime(endTime)
  const normalizedSeasonId = seasonId.trim()

  if (!classId) {
    return {
      ok: false,
      message: "Choose a class before saving the schedule.",
    }
  }

  if (!normalizedSeasonId) {
    return {
      ok: false,
      message: "Choose a schedule season before saving the schedule.",
    }
  }

  const scheduleSeason = await getScheduleSeason(normalizedSeasonId)

  if (!scheduleSeason.ok) {
    return {
      ok: false,
      message: scheduleSeason.message,
    }
  }

  if (!isDayOfWeek(normalizedDay)) {
    return {
      ok: false,
      message: "Choose a valid day of the week.",
    }
  }

  if (!normalizedStartTime || !normalizedEndTime) {
    return {
      ok: false,
      message: "Start and end times are required.",
    }
  }

  const dayStorageSample = await getDayStorageSample(scheduleId)
  const dayOfWeekValue =
    typeof dayStorageSample === "number"
      ? toDayNumber(normalizedDay, dayStorageSample)
      : normalizedDay
  const payload = {
    class_id: classId,
    season_id: normalizedSeasonId,
    day_of_week: dayOfWeekValue,
    start_time: normalizedStartTime,
    end_time: normalizedEndTime,
    is_active: isActive,
  }
  const supabase = createAdminClient()
  const save = (values: typeof payload & { capacity?: number | null }) =>
    scheduleId
      ? supabase
          .from("ClassSchedules")
          .update(values)
          .eq("schedule_id", scheduleId)
          .select("schedule_id")
          .maybeSingle<{ schedule_id: string | number }>()
      : supabase
          .from("ClassSchedules")
          .insert(values)
          .select("schedule_id")
          .maybeSingle<{ schedule_id: string | number }>()
  let { data: saved, error } = await save({ ...payload, capacity: normalizedCapacity })

  // Before the capacity migration, save the rest and say capacity was skipped.
  let capacitySkipped = false
  if (error && isMissingColumnError(error)) {
    capacitySkipped = normalizedCapacity !== null
    ;({ data: saved, error } = await save(payload))
  }

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  await logActivity({
    actorUserId: actor.userId,
    action: scheduleId ? "class_schedule.updated" : "class_schedule.created",
    entityType: "class_schedule",
    entityId: saved?.schedule_id ?? scheduleId ?? null,
    summary: `${scheduleId ? "Updated" : "Added"} a ${normalizedDay} class schedule (${normalizedStartTime}–${normalizedEndTime})${normalizedCapacity ? `, capacity ${normalizedCapacity}` : ""}`,
    details: { classId, seasonId: normalizedSeasonId, isActive, capacity: normalizedCapacity },
  })

  revalidateClassSchedulePaths()

  if (capacitySkipped) {
    return {
      ok: true,
      message: "Schedule saved. Capacity was not saved: apply the dashboard migration first.",
    }
  }

  return {
    ok: true,
    message: scheduleId ? "Class schedule updated." : "Class schedule added.",
  }
}

export async function deleteClassSchedule(
  scheduleId: string
): Promise<ActionResult> {
  const session = requireAdminSession(await getAccountSession())

  if (!scheduleId.trim()) {
    return {
      ok: false,
      message: "Choose a class schedule before deleting.",
    }
  }

  const supabase = createAdminClient()
  const { error } = await supabase
    .from("ClassSchedules")
    .update({
      is_active: false,
      archived_at: new Date().toISOString(),
    })
    .eq("schedule_id", scheduleId)

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  await logActivity({
    actorUserId: session.userId,
    action: "class_schedule.archived",
    entityType: "class_schedule",
    entityId: scheduleId,
    summary: "Deleted (archived) a class schedule",
  })

  revalidateClassSchedulePaths()

  return {
    ok: true,
    message: "Class schedule deleted.",
  }
}
