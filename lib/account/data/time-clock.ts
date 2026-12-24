import "server-only"

import { getDateKey, getDateKeyInTimeZone, getDateKeyStartInTimeZone } from "@/lib/date_keys"
import { createAdminClient } from "@/lib/supabase/admin"
import { fetchAllRows } from "@/lib/account/pagination"
import type { AdminCoachTimeClockGroup, AdminTimeClockReviewData, CoachTimeClockData, CoachTimeClockEntry } from "@/lib/account/types"
import { timeClockSelectColumns, type CoachProfile, type CoachTimeClockRow } from "@/lib/account/data/shared"

export function normalizeTimeClockStatus(status: string | null | undefined) {
  return status?.trim().toLowerCase() || "pending"
}

export function toCoachTimeClockEntry(row: CoachTimeClockRow): CoachTimeClockEntry {
  const entryId = row.time_clock_id ?? row.clock_in_at ?? "unknown"

  return {
    entryId: String(entryId),
    coachUserId: row.coach_user_id ?? "",
    workDate: row.work_date ?? null,
    clockInAt: row.clock_in_at ?? "",
    clockOutAt: row.clock_out_at ?? null,
    clockInNote: row.clock_in_note ?? null,
    clockOutNote: row.clock_out_note ?? null,
    status: normalizeTimeClockStatus(row.status),
    autoClockedOutAt: row.auto_clocked_out_at ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  }
}

export function getMonthStartInOrganizationTimeZone(year: number, month: number) {
  const normalizedYear = month > 12 ? year + 1 : year
  const normalizedMonth = month > 12 ? month - 12 : month
  const start = getDateKeyStartInTimeZone(
    `${normalizedYear}-${String(normalizedMonth).padStart(2, "0")}-01`
  )

  if (!start) {
    throw new Error("The pay period could not be calculated.")
  }

  return start
}

// Pay periods follow the organization's calendar month. Using the server's
// own time zone (UTC in production) would move month-end evening shifts into
// the next period and mislabel the period shown to admins.
export function getCurrentPayPeriod(now = new Date()) {
  const [year, month] = getDateKeyInTimeZone(now).split("-").map(Number)

  return {
    periodStart: getMonthStartInOrganizationTimeZone(year, month).toISOString(),
    periodEnd: getMonthStartInOrganizationTimeZone(year, month + 1).toISOString(),
  }
}

export function getEntryStartTime(entry: CoachTimeClockEntry) {
  const clockedInAt = Date.parse(entry.clockInAt)

  if (!Number.isNaN(clockedInAt)) {
    return clockedInAt
  }

  const workDayStart = entry.workDate
    ? getDateKeyStartInTimeZone(getDateKey(entry.workDate))
    : null

  return workDayStart ? workDayStart.getTime() : null
}

export function isEntryInPeriod(
  entry: CoachTimeClockEntry,
  periodStart: string,
  periodEnd: string
) {
  const startedAt = getEntryStartTime(entry)

  return (
    startedAt !== null &&
    startedAt >= Date.parse(periodStart) &&
    startedAt < Date.parse(periodEnd)
  )
}

// Only finished punches can be approved or denied.
export function isReviewablePendingEntry(entry: CoachTimeClockEntry) {
  return entry.status === "pending" && Boolean(entry.clockOutAt)
}

export function getEntryDurationMinutes(entry: CoachTimeClockEntry, now: Date) {
  const start = new Date(entry.clockInAt)
  const end = entry.clockOutAt ? new Date(entry.clockOutAt) : now

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 0
  }

  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60000))
}

export function getEntriesDurationMinutes(entries: CoachTimeClockEntry[], now: Date) {
  return entries.reduce(
    (total, entry) => total + getEntryDurationMinutes(entry, now),
    0
  )
}

export function getMetadataText(
  metadata: Record<string, unknown> | null | undefined,
  key: string
) {
  const value = metadata?.[key]

  return typeof value === "string" && value.trim() ? value.trim() : null
}

export function getFallbackCoachName(userId: string) {
  return `Coach ${userId.slice(0, 8)}`
}

export async function fetchCoachProfiles(userIds: string[]) {
  const uniqueUserIds = Array.from(new Set(userIds.filter(Boolean)))
  const supabase = createAdminClient()
  const profiles = new Map<string, CoachProfile>()

  await Promise.all(
    uniqueUserIds.map(async (userId) => {
      const { data, error } = await supabase.auth.admin.getUserById(userId)

      if (error || !data.user) {
        profiles.set(userId, {
          coachName: getFallbackCoachName(userId),
          coachPhone: null,
        })
        return
      }

      const metadata = data.user.user_metadata as
        | Record<string, unknown>
        | undefined
      const firstName = getMetadataText(metadata, "first_name")
      const lastName = getMetadataText(metadata, "last_name")
      const fullName =
        getMetadataText(metadata, "full_name") ??
        getMetadataText(metadata, "name") ??
        [firstName, lastName].filter(Boolean).join(" ").trim()
      const email = data.user.email ?? null
      const phone = getMetadataText(metadata, "phone") ?? data.user.phone ?? null

      profiles.set(userId, {
        coachName:
          fullName ||
          (email ? email.split("@")[0] : null) ||
          getFallbackCoachName(userId),
        coachPhone: phone,
      })
    })
  )

  return profiles
}

export async function getAdminTimeClockReviewData(): Promise<AdminTimeClockReviewData> {
  const now = new Date()
  const { periodStart, periodEnd } = getCurrentPayPeriod(now)
  const supabase = createAdminClient()
  let rows: CoachTimeClockRow[]

  try {
    rows = await fetchAllRows<CoachTimeClockRow>((from, to) =>
      supabase
        .from("CoachTimeClockEntries")
        .select(timeClockSelectColumns, { count: from === 0 ? "exact" : undefined })
        .order("clock_in_at", { ascending: false })
        .order("time_clock_id", { ascending: true })
        .range(from, to)
    )
  } catch (error) {
    return {
      periodStart,
      periodEnd,
      coaches: [],
      tableReady: false,
      message: error instanceof Error ? error.message : "Time entries are unavailable.",
    }
  }

  const historyEntries = rows.map(toCoachTimeClockEntry)
  const profiles = await fetchCoachProfiles(
    historyEntries.map((entry) => entry.coachUserId)
  )
  const groupsByCoach = new Map<string, AdminCoachTimeClockGroup>()

  historyEntries.forEach((entry) => {
    const coachUserId = entry.coachUserId || "unknown"
    const profile = profiles.get(coachUserId) ?? {
      coachName: getFallbackCoachName(coachUserId),
      coachPhone: null,
    }
    const group =
      groupsByCoach.get(coachUserId) ??
      ({
        coachUserId,
        coachName: profile.coachName,
        coachPhone: profile.coachPhone,
        currentPeriodEntries: [],
        historyEntries: [],
        currentPeriodMinutes: 0,
        historyMinutes: 0,
        pendingCount: 0,
      } satisfies AdminCoachTimeClockGroup)

    group.historyEntries.push(entry)

    if (isEntryInPeriod(entry, periodStart, periodEnd)) {
      group.currentPeriodEntries.push(entry)
    }

    groupsByCoach.set(coachUserId, group)
  })

  const coaches = Array.from(groupsByCoach.values())
    .map((group) => ({
      ...group,
      currentPeriodMinutes: getEntriesDurationMinutes(
        group.currentPeriodEntries,
        now
      ),
      historyMinutes: getEntriesDurationMinutes(group.historyEntries, now),
      // Count punches from earlier periods too, so unreviewed punches do not
      // drop out of the review queue when a new pay period starts.
      pendingCount: group.historyEntries.filter(isReviewablePendingEntry).length,
    }))
    .sort((first, second) => {
      if (first.pendingCount !== second.pendingCount) {
        return second.pendingCount - first.pendingCount
      }

      return first.coachName.localeCompare(second.coachName)
    })

  return {
    periodStart,
    periodEnd,
    coaches,
    tableReady: true,
    message: null,
  }
}

export async function getCoachTimeClockData(
  userId: string
): Promise<CoachTimeClockData> {
  const supabase = createAdminClient()
  const [recentResult, activeResult, confirmResult] = await Promise.all([
    supabase
      .from("CoachTimeClockEntries")
      .select(timeClockSelectColumns)
      .eq("coach_user_id", userId)
      .order("clock_in_at", { ascending: false })
      .limit(14),
    supabase
      .from("CoachTimeClockEntries")
      .select(timeClockSelectColumns)
      .eq("coach_user_id", userId)
      .is("clock_out_at", null)
      .order("clock_in_at", { ascending: false })
      .limit(1),
    supabase
      .from("CoachTimeClockEntries")
      .select(timeClockSelectColumns)
      .eq("coach_user_id", userId)
      .not("auto_clocked_out_at", "is", null)
      .or("status.is.null,status.eq.pending")
      .order("clock_in_at", { ascending: false }),
  ])

  const error = recentResult.error ?? activeResult.error ?? confirmResult.error

  if (error) {
    return {
      activeEntry: null,
      entriesToConfirm: [],
      recentEntries: [],
      tableReady: false,
      message: error.message,
    }
  }

  const recentEntries = ((recentResult.data ?? []) as CoachTimeClockRow[]).map(
    toCoachTimeClockEntry
  )
  const activeEntry =
    ((activeResult.data ?? []) as CoachTimeClockRow[])[0] ?? null

  return {
    activeEntry: activeEntry ? toCoachTimeClockEntry(activeEntry) : null,
    entriesToConfirm: ((confirmResult.data ?? []) as CoachTimeClockRow[]).map(
      toCoachTimeClockEntry
    ),
    recentEntries,
    tableReady: true,
    message: null,
  }
}
