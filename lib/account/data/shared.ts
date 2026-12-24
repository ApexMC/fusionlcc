import "server-only"

import { normalizeProgramType } from "@/lib/programs"
import { ENROLLED_STATUSES } from "@/lib/account/parent-enrollments"
import { hasBillingData } from "@/lib/account/reporting"
import { formatDay } from "@/lib/scheduling"
import { formatLocalTime } from "@/lib/local_time"
import type { AthleteRecord, CheerEnrollmentDisplayRecord, CheerEnrollmentRecord, CheerScheduleDisplayRecord, ClassRecord, ClassSessionAttendanceStatus, EnrollmentDisplayRecord, EnrollmentRecord, ParentRecord } from "@/lib/account/types"

export const enrollmentSelectWithPayments = `
  enrollment_id,
  class_id,
  schedule_id,
  athlete_id,
  status,
  selection_required,
  created_at,
  stripe_customer_id,
  stripe_subscription_id,
  subscription_status,
  current_period_start,
  current_period_end,
  payment_status,
  Athletes(
    athlete_id,
    created_at,
    first_name,
    last_name,
    user_id,
    parent_id,
    Parents(parent_id, user_id, first_name, last_name, phone, email)
  ),
  ClassSchedules(
    schedule_id,
    class_id,
    day_of_week,
    start_time,
    end_time,
    is_active,
    Classes(class_id, class_name, type, program_type, billing_day, stripe_price_id)
  )
`

export const enrollmentSelectBase = `
  enrollment_id,
  class_id,
  schedule_id,
  athlete_id,
  status,
  selection_required,
  Athletes(
    athlete_id,
    created_at,
    first_name,
    last_name,
    user_id,
    parent_id,
    Parents(parent_id, user_id, first_name, last_name, phone, email)
  ),
  ClassSchedules(
    schedule_id,
    class_id,
    day_of_week,
    start_time,
    end_time,
    Classes(class_id, class_name, type)
  )
`

export const cheerEnrollmentSelect = `
  enrollment_id,
  athlete_id,
  team_id,
  status,
  contract_signed,
  enrolled_at,
  created_at,
  parent_id,
  stripe_customer_id,
  subscription_status,
  current_period_start,
  current_period_end,
  payment_status,
  schedule_id,
  selection_required,
  tuition_subscription_id,
  fee_subscription_id
`

export type ClassScheduleRow = {
  schedule_id: string | number
  class_id?: string | number | null
  season_id?: string | number | null
  day_of_week?: string | number | null
  start_time?: string | null
  end_time?: string | null
  is_active?: boolean | null
  created_at?: string | null
  capacity?: number | null
}

export type CheerScheduleRow = {
  schedule_id: string | number
  team_id?: string | number | null
  day_of_week?: string | number | null
  start_time?: string | null
  end_time?: string | null
  is_active?: boolean | null
  created_at?: string | null
  archived_at?: string | null
}

export type ScheduleSeasonRow = {
  season_id: string | number
  season?: string | null
  is_active?: boolean | null
}

export type ClassSessionRow = {
  session_id: string | number
  class_id?: string | number | null
  schedule_id?: string | number | null
  date?: string | null
  starts_at?: string | null
  ends_at?: string | null
  status?: string | null
  type?: string | null
}

export type CheerSessionRow = {
  session_id: string | number
  team_id?: string | number | null
  schedule_id?: string | number | null
  date?: string | null
  starts_at?: string | null
  ends_at?: string | null
  status?: string | null
  type?: string | null
}

export type DeadPeriodRow = {
  period_id: string | number
  starts_at?: string | null
  ends_at?: string | null
}

export type ClassSessionAttendanceRow = {
  attendance_id?: string | number
  session_id?: string | number | null
  enrollment_id?: string | number | null
  athlete_id?: string | number | null
  is_makeup?: boolean | null
  attendance_status?: ClassSessionAttendanceStatus | null
  notes?: string | null
  reviewed_at?: string | null
  reviewed_by?: string | null
}

export type CoachTimeClockRow = {
  time_clock_id?: string | number
  coach_user_id?: string | null
  work_date?: string | null
  clock_in_at?: string | null
  clock_out_at?: string | null
  clock_in_note?: string | null
  clock_out_note?: string | null
  status?: string | null
  auto_clocked_out_at?: string | null
  created_at?: string | null
  updated_at?: string | null
}

export type CoachProfile = {
  coachName: string
  coachPhone: string | null
}

export const seasonOrder = ["spring", "summer", "fall", "winter"]
export const rosterEnrollmentStatuses: ReadonlySet<string> = new Set(ENROLLED_STATUSES)
export const timeClockSelectColumns =
  "time_clock_id,coach_user_id,work_date,clock_in_at,clock_out_at,clock_in_note,clock_out_note,status,auto_clocked_out_at,created_at,updated_at"

export function firstRelation<T>(value: T | T[] | null | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export function toId(value: string | number | null | undefined) {
  return value === null || value === undefined ? null : String(value)
}

export function normalizeSeason(value: string | null | undefined) {
  return String(value ?? "").trim().toLowerCase()
}

export function formatSeason(value: string | null | undefined) {
  const normalized = normalizeSeason(value)

  if (!normalized) {
    return "Unassigned"
  }

  return normalized.charAt(0).toUpperCase() + normalized.slice(1)
}

export function formatScheduleLabel(
  dayOfWeek: string | number | null | undefined,
  startTime: string | null | undefined,
  endTime: string | null | undefined
) {
  return `${formatDay(dayOfWeek)} ${formatLocalTime(
    startTime
  )} - ${formatLocalTime(endTime)}`
}

export function getClassFallbackName(
  classId: string | number | null | undefined
): string {
  if (classId === null || classId === undefined) {
    return "Unassigned class"
  }

  return `Class #${classId}`
}

export function resolveBillingDay(
  classRecord: Pick<ClassRecord, "billing_day" | "program_type" | "type"> | null
) {
  if (classRecord?.billing_day === 1 || classRecord?.billing_day === 15) {
    return classRecord.billing_day
  }

  const programType = normalizeProgramType(
    classRecord?.program_type ?? classRecord?.type ?? null
  )

  if (programType === "competitive_cheer") {
    return 1
  }

  if (programType === "gymnastics") {
    return 15
  }

  return null
}

export function toDisplayEnrollment(
  enrollment: EnrollmentRecord
): EnrollmentDisplayRecord {
  const athlete = firstRelation(enrollment.Athletes)
  const parent = firstRelation(athlete?.Parents)
  const classSchedule = firstRelation(enrollment.ClassSchedules)
  const classRecord = firstRelation(classSchedule?.Classes)
  const athleteName = [athlete?.first_name, athlete?.last_name]
    .filter(Boolean)
    .join(" ")
  const parentName = [parent?.first_name, parent?.last_name]
    .filter(Boolean)
    .join(" ")
  const classId = toId(
    enrollment.class_id ?? classSchedule?.class_id ?? classRecord?.class_id
  )
  const scheduleId = toId(enrollment.schedule_id ?? classSchedule?.schedule_id)
  const className = classRecord?.class_name ?? getClassFallbackName(classId)
  const scheduleLabel = classSchedule
    ? formatScheduleLabel(
        classSchedule.day_of_week,
        classSchedule.start_time,
        classSchedule.end_time
      )
    : null
  const programType = normalizeProgramType(
    classRecord?.program_type ?? classRecord?.type ?? null
  )

  return {
    enrollmentId: String(enrollment.enrollment_id),
    athleteId: toId(enrollment.athlete_id ?? athlete?.athlete_id),
    athleteCreatedAt: athlete?.created_at ?? null,
    athleteName: athleteName || "Unknown athlete",
    parentName: parentName || "Unknown parent",
    parentPhone: parent?.phone ?? null,
    parentEmail: parent?.email ?? null,
    scheduleId,
    classId,
    className,
    classType: classRecord?.type ?? null,
    scheduleLabel,
    selectionRequired: enrollment.selection_required === true,
    programType,
    billingDay: resolveBillingDay(classRecord ?? null),
    status: enrollment.status ?? "unknown",
    createdAt: enrollment.created_at ?? null,
    stripePriceId: classRecord?.stripe_price_id ?? null,
    stripeCustomerId: enrollment.stripe_customer_id ?? null,
    stripeSubscriptionId: enrollment.stripe_subscription_id ?? null,
    billingDataAvailable: hasBillingData(enrollment, [
      "stripe_subscription_id", "subscription_status", "payment_status",
    ]),
    subscriptionStatus: enrollment.subscription_status ?? null,
    paymentStatus: enrollment.payment_status ?? null,
    currentPeriodStart: enrollment.current_period_start ?? null,
    currentPeriodEnd: enrollment.current_period_end ?? null,
  }
}

export function toDisplayCheerEnrollment(
  enrollment: CheerEnrollmentRecord,
  indexes: {
    athleteById: Map<string, AthleteRecord>
    parentById: Map<string, ParentRecord>
    teamNameById: Map<string, string>
    scheduleById: Map<string, CheerScheduleDisplayRecord>
  }
): CheerEnrollmentDisplayRecord {
  const athleteId = toId(enrollment.athlete_id)
  const athlete = athleteId ? indexes.athleteById.get(athleteId) : null
  const athleteParent = firstRelation(athlete?.Parents)
  const parentId = toId(enrollment.parent_id ?? athlete?.parent_id)
  const parent = parentId
    ? indexes.parentById.get(parentId) ?? athleteParent
    : athleteParent
  const teamId = toId(enrollment.team_id)
  const scheduleId = toId(enrollment.schedule_id)
  const schedule = scheduleId ? indexes.scheduleById.get(scheduleId) : null
  const athleteName = [athlete?.first_name, athlete?.last_name]
    .filter(Boolean)
    .join(" ")
  const parentName = [parent?.first_name, parent?.last_name]
    .filter(Boolean)
    .join(" ")

  return {
    enrollmentId: String(enrollment.enrollment_id),
    athleteId,
    athleteName:
      athleteName || (athleteId ? `Athlete #${athleteId}` : "Unknown athlete"),
    parentId,
    parentName: parentName || "Unknown parent",
    parentPhone: parent?.phone ?? null,
    parentEmail: parent?.email ?? null,
    teamId,
    teamName:
      (teamId ? indexes.teamNameById.get(teamId) : null) ??
      schedule?.teamName ??
      (teamId ? `Team #${teamId}` : "Unassigned team"),
    scheduleId,
    scheduleLabel: schedule?.scheduleLabel ?? null,
    status: enrollment.status ?? "unknown",
    contractSigned: enrollment.contract_signed === true,
    selectionRequired: enrollment.selection_required === true,
    createdAt: enrollment.created_at ?? enrollment.enrolled_at ?? null,
    stripeCustomerId: enrollment.stripe_customer_id ?? null,
    tuitionSubscriptionId: enrollment.tuition_subscription_id ?? null,
    feeSubscriptionId: enrollment.fee_subscription_id ?? null,
    billingDataAvailable: hasBillingData(enrollment, [
      "tuition_subscription_id", "fee_subscription_id", "subscription_status", "payment_status",
    ]),
    subscriptionStatus: enrollment.subscription_status ?? null,
    paymentStatus: enrollment.payment_status ?? null,
    currentPeriodStart: enrollment.current_period_start ?? null,
    currentPeriodEnd: enrollment.current_period_end ?? null,
  }
}
