"use server"

import { revalidatePath } from "next/cache"

import { logActivity } from "@/lib/account/activity-log"
import { isMissingColumnError } from "@/lib/account/schema-errors"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { fetchAllRows } from "@/lib/account/pagination"
import { sendContactEmail } from "@/lib/contact/email"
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

type ParentEmailRow = {
  email?: string | null
}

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

async function getParentNotificationEmails() {
  const supabase = createAdminClient()
  let parentRows: ParentEmailRow[]

  // Page through every parent: a single select stops at the API row limit,
  // which would silently leave the remaining families out of the notice.
  try {
    parentRows = await fetchAllRows<ParentEmailRow>((from, to) =>
      supabase
        .from("Parents")
        .select("email", { count: from === 0 ? "exact" : undefined })
        .order("parent_id", { ascending: true })
        .range(from, to)
    )
  } catch (error) {
    return {
      ok: false as const,
      message: error instanceof Error ? error.message : "Parent emails could not be loaded.",
      parentEmails: [],
    }
  }

  const parentEmailsByAddress = new Map<string, string>()

  parentRows.forEach((parent) => {
    const parentEmail = parent.email?.trim()

    if (parentEmail) {
      parentEmailsByAddress.set(parentEmail.toLowerCase(), parentEmail)
    }
  })

  return {
    ok: true as const,
    message: "",
    parentEmails: Array.from(parentEmailsByAddress.values()),
  }
}

async function sendScheduleSeasonChangeNotice(
  seasonName: string | null
): Promise<ActionResult> {
  const parentEmailResult = await getParentNotificationEmails()

  if (!parentEmailResult.ok) {
    return {
      ok: false,
      message: parentEmailResult.message,
      emailedParentCount: 0,
    }
  }

  if (!parentEmailResult.parentEmails.length) {
    return {
      ok: true,
      message: "No parent email addresses were found.",
      emailedParentCount: 0,
      warning: "No parent email addresses were found.",
    }
  }

  try {
    await sendContactEmail({
      email: process.env.CONTACT_FROM_EMAIL,
      subject: `LCC Schedule Season Changed: ${formatSeason(
        seasonName
      )} now active`,
      message: buildScheduleSeasonChangeMessage(seasonName),
      bcc: parentEmailResult.parentEmails,
    })
  } catch (error) {
    return {
      ok: false,
      message: getErrorMessage(error),
      emailedParentCount: 0,
    }
  }

  return {
    ok: true,
    message: `Emailed ${parentEmailResult.parentEmails.length} parent${
      parentEmailResult.parentEmails.length === 1 ? "" : "s"
    } to update enrollment schedules.`,
    emailedParentCount: parentEmailResult.parentEmails.length,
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
  const { error: deactivateError } = await supabase
    .from("ScheduleSeasons")
    .update({ is_active: false })
    .neq("season_id", normalizedSeasonId)

  if (deactivateError) {
    return {
      ok: false,
      message: deactivateError.message,
    }
  }

  const { error } = await supabase
    .from("ScheduleSeasons")
    .update({ is_active: true })
    .eq("season_id", normalizedSeasonId)

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  const { error: rpcError } = await supabase.rpc(
    "switch_schedule_season",
    {
      p_season_id: normalizedSeasonId,
      p_days_to_generate: 30,
    }
  )

  if (rpcError) {
    // The active flags above already changed, so refresh the views. Return
    // the reason instead of throwing: thrown action errors are redacted in
    // production and the admin would only see a generic failure.
    revalidateClassSchedulePaths()

    return {
      ok: false,
      message: `Unable to switch season: ${rpcError.message}`,
    }
  }

  const noticeResult = await sendScheduleSeasonChangeNotice(
    scheduleSeason.season.season
  )

  revalidateClassSchedulePaths()

  const activationMessage = `${formatSeason(
    scheduleSeason.season.season
  )} schedule activated.`

  if (!noticeResult.ok) {
    return {
      ok: true,
      message: `${activationMessage} Parent notification failed to send: ${noticeResult.message}`,
      emailedParentCount: 0,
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
