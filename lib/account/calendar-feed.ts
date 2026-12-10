import "server-only"

import { randomBytes } from "node:crypto"

import type { CalendarSession } from "@/lib/calendar"
import { getDateTimeInTimeZone, shiftDateKey } from "@/lib/date_keys"
import { isMissingSchemaError } from "@/lib/account/schema-errors"
import { createAdminClient } from "@/lib/supabase/admin"

export const calendarFeedTokenPattern = /^[A-Za-z0-9_-]{32,64}$/

export class CalendarFeedUnavailableError extends Error {
  constructor() {
    super("Calendar subscriptions are not set up yet. Please contact the gym.")
    this.name = "CalendarFeedUnavailableError"
  }
}

function newToken() {
  return randomBytes(24).toString("base64url")
}

/** Returns the family's feed token, creating one the first time. */
export async function getOrCreateCalendarFeedToken(familyUserId: string, rotate = false) {
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from("Parents")
    .select("parent_id,calendar_feed_token")
    .eq("user_id", familyUserId)
    .maybeSingle<{ parent_id: string | number; calendar_feed_token: string | null }>()

  if (error) {
    if (isMissingSchemaError(error)) throw new CalendarFeedUnavailableError()
    throw new Error(error.message)
  }

  if (!data) throw new Error("Your family profile could not be found.")
  if (data.calendar_feed_token && !rotate) return data.calendar_feed_token

  const token = newToken()
  const { error: updateError } = await supabase
    .from("Parents")
    .update({ calendar_feed_token: token })
    .eq("parent_id", data.parent_id)

  if (updateError) throw new Error(updateError.message)
  return token
}

export async function findFamilyUserIdByFeedToken(token: string) {
  if (!calendarFeedTokenPattern.test(token)) return null

  const { data, error } = await createAdminClient()
    .from("Parents")
    .select("user_id")
    .eq("calendar_feed_token", token)
    .maybeSingle<{ user_id: string | null }>()

  if (error) {
    if (isMissingSchemaError(error)) return null
    throw new Error(error.message)
  }

  return data?.user_id ?? null
}

function escapeText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/([,;])/g, "\\$1")
}

/** Folds content lines at 75 octets as RFC 5545 requires. */
function foldLine(line: string) {
  const bytes = Buffer.from(line, "utf8")
  if (bytes.length <= 75) return line

  const parts: string[] = []
  let current = ""
  let currentLength = 0
  for (const character of line) {
    const length = Buffer.byteLength(character, "utf8")
    const limit = parts.length ? 74 : 75
    if (currentLength + length > limit) {
      parts.push(current)
      current = ""
      currentLength = 0
    }
    current += character
    currentLength += length
  }
  parts.push(current)
  return parts.join("\r\n ")
}

function formatUtc(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")
}

function formatDateValue(dateKey: string) {
  return dateKey.replace(/-/g, "")
}

export function buildCalendarFeed({
  sessions,
  calendarName,
  host,
}: {
  sessions: CalendarSession[]
  calendarName: string
  host: string
}) {
  const stamp = formatUtc(new Date())
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Fusion LCC//Family Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(calendarName)}`,
    "X-PUBLISHED-TTL:PT1H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  ]

  for (const session of sessions) {
    const canceled = ["canceled", "cancelled"].includes(session.status.trim().toLowerCase())
    const start = session.startsAt
      ? getDateTimeInTimeZone(session.sessionDate, session.startsAt)
      : null
    const end = session.endsAt
      ? getDateTimeInTimeZone(session.sessionDate, session.endsAt)
      : null
    const athletes = session.athletes?.length
      ? session.athletes.map((athlete) =>
          athlete.absence ? `${athlete.athleteName} (absence reported)` : athlete.athleteName
        )
      : session.athleteNames ?? []
    const description = [
      athletes.length ? `Athletes: ${athletes.join(", ")}` : null,
      session.type?.toLowerCase() === "makeup" ? "Makeup session" : null,
      canceled ? "This session is canceled." : null,
    ].filter(Boolean).join("\n")

    lines.push("BEGIN:VEVENT")
    lines.push(`UID:${session.sessionId.replace(":", "-")}@${host}`)
    lines.push(`DTSTAMP:${stamp}`)

    if (start) {
      lines.push(`DTSTART:${formatUtc(start)}`)
      lines.push(`DTEND:${formatUtc(end && end > start ? end : new Date(start.getTime() + 60 * 60 * 1000))}`)
    } else {
      lines.push(`DTSTART;VALUE=DATE:${formatDateValue(session.sessionDate)}`)
      lines.push(`DTEND;VALUE=DATE:${formatDateValue(shiftDateKey(session.sessionDate, 1))}`)
    }

    lines.push(`SUMMARY:${escapeText(`${canceled ? "Canceled: " : ""}${session.className}`)}`)
    if (description) lines.push(`DESCRIPTION:${escapeText(description)}`)
    lines.push(`STATUS:${canceled ? "CANCELLED" : "CONFIRMED"}`)
    lines.push("END:VEVENT")
  }

  lines.push("END:VCALENDAR")
  return `${lines.map(foldLine).join("\r\n")}\r\n`
}
