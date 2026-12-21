"use server"

import { revalidatePath } from "next/cache"

import { parseDateKeyParts } from "@/lib/date_keys"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { getParentEmailAddress, sendContactEmail } from "@/lib/contact/email"
import { classCancellationMessage } from "@/lib/contact/messages"
import {
  addMinutesToLocalTime,
  formatLocalTime,
  normalizeLocalTime,
} from "@/lib/local_time"
import { createAdminClient } from "@/lib/supabase/admin"
import { formatDay } from "@/lib/scheduling"
import { logAdminResult } from "@/lib/account/activity-log"

type ActionResult = {
  ok: boolean
  message: string
  emailedParentCount?: number
  warning?: string
}

type MakeupSessionInput = {
  sourceSessionId: string
  sessionDate: string
  startTime: string
  durationMinutes: number
}

type CancellationNoticeContext = {
  classSession: ClassSessionRow
  className: string
  schedule: ClassScheduleRow | null
  recipients: CancellationRecipient[]
}

type CancellationRecipient = {
  email: string
  parentId: string | null
  athleteNames: Set<string>
}

type ClassSessionRow = {
  session_id: string | number
  class_id?: string | number | null
  schedule_id?: string | number | null
  date?: string | null
  starts_at?: string | null
  ends_at?: string | null
  status?: string | null
  type?: string | null
}

type ClassRow = {
  class_id: string | number
  class_name?: string | null
}

type ClassScheduleRow = {
  schedule_id: string | number
  day_of_week?: string | number | null
  start_time?: string | null
  end_time?: string | null
}

type ParentRow = {
  parent_id?: string | number | null
  email?: string | null
}

type AthleteRow = {
  first_name?: string | null
  last_name?: string | null
  Parents?: ParentRow | ParentRow[] | null
}

type EnrollmentRow = {
  Athletes?: AthleteRow | AthleteRow[] | null
}

const rosterEnrollmentStatuses = ["approved", "active"] as const

function firstRelation<T>(value: T | T[] | null | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function toId(value: string | number | null | undefined) {
  return value === null || value === undefined ? null : String(value)
}

function normalizeStatus(value: string | null | undefined) {
  return value?.trim().toLowerCase() || "scheduled"
}

function normalizeDateInput(value: string) {
  const normalized = value.trim()

  return parseDateKeyParts(normalized) ? normalized : null
}

function formatDate(value: string | null | undefined) {
  if (!value) {
    return "Date TBD"
  }

  const dateText = value.match(/^(\d{4}-\d{2}-\d{2})/)?.[1]
  const date = dateText ? new Date(`${dateText}T00:00:00`) : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date)
}

function formatScheduleLabel(schedule: ClassScheduleRow | null) {
  if (!schedule) {
    return "Unscheduled"
  }

  return `${formatDay(schedule.day_of_week)} ${formatLocalTime(
    schedule.start_time
  )} - ${formatLocalTime(schedule.end_time)}`
}

function formatSessionTime(
  session: ClassSessionRow,
  schedule: ClassScheduleRow | null
) {
  return `${formatLocalTime(
    session.starts_at ?? schedule?.start_time
  )} - ${formatLocalTime(session.ends_at ?? schedule?.end_time)}`
}

function getDisplayName(firstName?: string | null, lastName?: string | null) {
  return [firstName, lastName].filter(Boolean).join(" ").trim()
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown email error."
}

async function getCancellationNoticeContext(
  sessionId: string
): Promise<
  | { ok: true; context: CancellationNoticeContext }
  | { ok: false; message: string }
> {
  const supabase = createAdminClient()
  const { data: sessionData, error: sessionError } = await supabase
    .from("ClassSessions")
    .select("session_id,class_id,schedule_id,date,starts_at,ends_at,status,type")
    .eq("session_id", sessionId)
    .maybeSingle()

  if (sessionError) {
    return {
      ok: false,
      message: sessionError.message,
    }
  }

  if (!sessionData) {
    return {
      ok: false,
      message: "Session not found.",
    }
  }

  const classSession = sessionData as ClassSessionRow
  const classId = toId(classSession.class_id)
  const scheduleId = toId(classSession.schedule_id)
  let className = classId ? `Class #${classId}` : "Class session"
  let schedule: ClassScheduleRow | null = null
  let enrollments: EnrollmentRow[] = []

  if (classId) {
    const { data: classData, error: classError } = await supabase
      .from("Classes")
      .select("class_id,class_name")
      .eq("class_id", classId)
      .maybeSingle()

    if (classError) {
      return {
        ok: false,
        message: classError.message,
      }
    }

    className = ((classData as ClassRow | null)?.class_name ?? className).trim()
  }

  if (scheduleId) {
    const { data: scheduleData, error: scheduleError } = await supabase
      .from("ClassSchedules")
      .select("schedule_id,day_of_week,start_time,end_time")
      .eq("schedule_id", scheduleId)
      .maybeSingle()

    if (scheduleError) {
      return {
        ok: false,
        message: scheduleError.message,
      }
    }

    schedule = (scheduleData as ClassScheduleRow | null) ?? null

    const { data: enrollmentData, error: enrollmentError } = await supabase
      .from("Enrollments")
      .select(
        `
          Athletes(
            first_name,
            last_name,
            Parents(parent_id, email)
          )
        `
      )
      .eq("schedule_id", scheduleId)
      .in("status", [...rosterEnrollmentStatuses])

    if (enrollmentError) {
      return {
        ok: false,
        message: enrollmentError.message,
      }
    }

    enrollments = (enrollmentData ?? []) as EnrollmentRow[]
  }

  const recipientsByEmail = new Map<string, CancellationRecipient>()

  for (const enrollment of enrollments) {
    const athlete = firstRelation(enrollment.Athletes)
    const parent = firstRelation(athlete?.Parents)
    const email = getParentEmailAddress(parent?.email)
    if (!email) continue

    const key = email.toLowerCase()
    const parentId = toId(parent?.parent_id)
    const recipient = recipientsByEmail.get(key) ?? { email, parentId, athleteNames: new Set<string>() }
    recipientsByEmail.set(key, recipient)

    // An address shared across parent records gets a notice with schedule details only.
    if (!parentId || recipient.parentId !== parentId) {
      recipient.parentId = null
      recipient.athleteNames.clear()
      continue
    }

    const athleteName = getDisplayName(athlete?.first_name, athlete?.last_name)
    if (athleteName) recipient.athleteNames.add(athleteName)
  }

  return {
    ok: true,
    context: {
      classSession,
      className,
      schedule,
      recipients: Array.from(recipientsByEmail.values()),
    },
  }
}

async function sendCancellationDecisionEmail({
  sourceSessionId,
  makeupSession,
}: {
  sourceSessionId: string
  makeupSession?: ClassSessionRow
}): Promise<ActionResult> {
  const contextResult = await getCancellationNoticeContext(sourceSessionId)

  if (!contextResult.ok) {
    return contextResult
  }

  const { classSession, className, schedule, recipients } = contextResult.context

  if (!["canceled", "cancelled"].includes(normalizeStatus(classSession.status))) {
    return {
      ok: false,
      message: "Cancel the session before emailing parents.",
      emailedParentCount: 0,
    }
  }

  if (!recipients.length) {
    return {
      ok: true,
      message: "No usable parent email addresses were found.",
      emailedParentCount: 0,
    }
  }

  const sessionDetails = {
    className,
    date: formatDate(classSession.date),
    time: formatSessionTime(classSession, schedule),
    schedule: formatScheduleLabel(schedule),
    makeup: makeupSession ? {
      date: formatDate(makeupSession.date),
      time: formatSessionTime(makeupSession, null),
    } : undefined,
  }
  let sent = 0

  try {
    for (const { email, athleteNames } of recipients) {
      await sendContactEmail({
        to: email,
        message: classCancellationMessage({ ...sessionDetails, familyAthleteNames: [...athleteNames] }),
      })
      sent++
    }
  } catch (error) {
    return {
      ok: false,
      message: `Sent to ${sent} of ${recipients.length} parent addresses before delivery stopped. ${getErrorMessage(error)}`,
      emailedParentCount: sent,
    }
  }

  return {
    ok: true,
    message: makeupSession
      ? `Emailed ${sent} parent${
          sent === 1 ? "" : "s"
        } with cancellation and makeup details.`
      : `Emailed ${sent} parent${
          sent === 1 ? "" : "s"
        } with cancellation details.`,
    emailedParentCount: sent,
  }
}

async function cancelClassSessionAction(
  sessionId: string
): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  if (!sessionId.trim()) {
    return {
      ok: false,
      message: "Choose a session before canceling.",
    }
  }

  const supabase = createAdminClient()
  const { data: sessionData, error: sessionError } = await supabase
    .from("ClassSessions")
    .select("session_id,class_id,schedule_id,date,starts_at,ends_at,status")
    .eq("session_id", sessionId)
    .maybeSingle()

  if (sessionError) {
    return {
      ok: false,
      message: sessionError.message,
    }
  }

  if (!sessionData) {
    return {
      ok: false,
      message: "Session not found.",
    }
  }

  const classSession = sessionData as ClassSessionRow
  const normalizedStatus = normalizeStatus(classSession.status)

  if (["canceled", "cancelled"].includes(normalizedStatus)) {
    return {
      ok: false,
      message: "This session is already canceled.",
    }
  }

  if (normalizedStatus !== "scheduled") {
    return {
      ok: false,
      message: "Only scheduled sessions can be canceled.",
    }
  }

  const { error: updateError } = await supabase
    .from("ClassSessions")
    .update({ status: "canceled" })
    .eq("session_id", sessionId)

  if (updateError) {
    return {
      ok: false,
      message: updateError.message,
    }
  }

  revalidatePath("/account")
  revalidatePath("/account/admin/sessions")
  revalidatePath("/account/coach/sessions")
  revalidatePath("/classes/calendar")

  return {
    ok: true,
    message:
      "Session canceled. Choose whether to create a makeup session before notifying parents.",
  }
}

async function sendClassSessionCancellationNoticeAction(
  sessionId: string
): Promise<ActionResult> {
  requireAdminSession(await getAccountSession())

  if (!sessionId.trim()) {
    return {
      ok: false,
      message: "Choose a canceled session before emailing parents.",
    }
  }

  const noticeResult = await sendCancellationDecisionEmail({
    sourceSessionId: sessionId,
  })

  if (!noticeResult.ok) {
    return {
      ...noticeResult,
      message: `Cancellation email delivery stopped. ${noticeResult.message}`,
    }
  }

  return noticeResult
}

async function createMakeupClassSessionAction({
  sourceSessionId,
  sessionDate,
  startTime,
  durationMinutes,
}: MakeupSessionInput): Promise<ActionResult & { sessionId?: string }> {
  requireAdminSession(await getAccountSession())

  const normalizedDate = normalizeDateInput(sessionDate)
  const normalizedStartTime = normalizeLocalTime(startTime)
  const normalizedDuration = Number(durationMinutes)

  if (!sourceSessionId.trim()) {
    return {
      ok: false,
      message: "Choose the canceled session before creating a makeup.",
    }
  }

  if (!normalizedDate) {
    return {
      ok: false,
      message: "Choose a valid makeup session date.",
    }
  }

  if (!normalizedStartTime) {
    return {
      ok: false,
      message: "Choose a valid makeup session start time.",
    }
  }

  if (
    !Number.isInteger(normalizedDuration) ||
    normalizedDuration < 15 ||
    normalizedDuration > 480
  ) {
    return {
      ok: false,
      message: "Duration must be between 15 minutes and 8 hours.",
    }
  }

  const startsAt = normalizedStartTime
  const endsAt = addMinutesToLocalTime(startsAt, normalizedDuration)

  if (!endsAt) {
    return {
      ok: false,
      message: "Unable to calculate the makeup session end time.",
    }
  }

  const supabase = createAdminClient()
  const { data: sourceSessionData, error: sourceSessionError } = await supabase
    .from("ClassSessions")
    .select("session_id,class_id,schedule_id,status")
    .eq("session_id", sourceSessionId)
    .maybeSingle()

  if (sourceSessionError) {
    return {
      ok: false,
      message: sourceSessionError.message,
    }
  }

  if (!sourceSessionData) {
    return {
      ok: false,
      message: "Canceled session not found.",
    }
  }

  const sourceSession = sourceSessionData as ClassSessionRow

  if (!["canceled", "cancelled"].includes(normalizeStatus(sourceSession.status))) {
    return {
      ok: false,
      message: "Cancel the original session before creating a makeup.",
    }
  }

  const { data, error } = await supabase
    .from("ClassSessions")
    .insert({
      class_id: sourceSession.class_id ?? null,
      schedule_id: sourceSession.schedule_id ?? null,
      date: normalizedDate,
      starts_at: startsAt,
      ends_at: endsAt,
      status: "scheduled",
      type: "makeup",
    })
    .select("session_id,class_id,schedule_id,date,starts_at,ends_at,status,type")
    .single()

  if (error) {
    return {
      ok: false,
      message: error.message,
    }
  }

  const makeupSession = data as ClassSessionRow
  const noticeResult = await sendCancellationDecisionEmail({
    sourceSessionId,
    makeupSession,
  })

  revalidatePath("/account")
  revalidatePath("/account/admin/sessions")
  revalidatePath("/account/coach/sessions")
  revalidatePath("/classes/calendar")

  if (!noticeResult.ok) {
    return {
      ok: true,
      message: `Makeup session created. ${noticeResult.message}`,
      sessionId: String(makeupSession.session_id),
      emailedParentCount: noticeResult.emailedParentCount,
      warning: noticeResult.message,
    }
  }

  return {
    ok: true,
    message: `Makeup session created. ${noticeResult.message}`,
    sessionId: String(makeupSession.session_id),
    emailedParentCount: noticeResult.emailedParentCount,
  }
}

export async function cancelClassSession(...args: Parameters<typeof cancelClassSessionAction>) {
  return logAdminResult(await cancelClassSessionAction(...args), () => ({ action: "session.canceled", entityType: "session", entityId: args[0], summary: `Canceled class session #${args[0]}` }))
}

export async function sendClassSessionCancellationNotice(...args: Parameters<typeof sendClassSessionCancellationNoticeAction>) {
  return logAdminResult(await sendClassSessionCancellationNoticeAction(...args), () => ({ action: "session.notice_sent", entityType: "session", entityId: args[0], summary: `Emailed families about canceled class session #${args[0]}` }))
}

export async function createMakeupClassSession(...args: Parameters<typeof createMakeupClassSessionAction>) {
  return logAdminResult(await createMakeupClassSessionAction(...args), (result) => ({ action: "session.makeup_created", entityType: "session", entityId: result.sessionId, summary: `Scheduled a makeup on ${args[0].sessionDate} for class session #${args[0].sourceSessionId}` }))
}
