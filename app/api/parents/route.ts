import { NextResponse, type NextRequest } from "next/server"
import { matchesSearchQuery } from "@/lib/search-text"
import { formatPhoneNumber } from "@/functions/shared_functions"
import { getAccountSession, requireAdminSession } from "@/lib/account/auth"
import { fetchAllRows, isSchemaCompatibilityError } from "@/lib/account/pagination"
import {
  getEnrollmentPaymentStatus,
  isClassPaymentWaiverCheerEnrollment,
  isCurrentParentEnrollment,
  type LinkedFamily,
  type ParentAthleteSummary,
  type ParentEnrollmentPaymentRow,
} from "@/lib/account/parent-enrollments"
import {
  CUSTOMER_PAYMENT_FILTERS,
  getCustomerEnrollments,
  getProgramOptions,
  isPaymentFilterMatch,
  matchesPaymentFilter,
  matchesProgramFilter,
  parseCustomerPaymentFilter,
  parseCustomerProgramFilter,
  type CustomerPaymentFilter,
} from "@/lib/account/customer-payments"
import { enrollmentPaymentStatusDetails, getParentPaymentStatus } from "@/lib/account/parent-enrollments"
import { fetchScheduledEnds } from "@/lib/account/scheduled-end"
import { formatLocalTime } from "@/lib/local_time"
import { formatDay } from "@/lib/scheduling"
import { createAdminClient } from "@/lib/supabase/admin"

type ParentRow = {
  parent_id: string | number
  user_id?: string | null
  phone?: string | null
  balance?: number | string | null
  athletes?: ParentAthleteSummary[]
  linkedFamily?: LinkedFamily | null
  [key: string]: unknown
}

type AuthorizedAccountRow = {
  authorized_user_id: string
  primary_user_id: string
}

type AthleteRow = {
  athlete_id: string | number
  parent_id?: string | number | null
  user_id?: string | null
  first_name?: string | null
  last_name?: string | null
  dob?: string | null
  shirt_size?: string | null
}

type ClassRow = {
  class_id: string | number
  class_name?: string | null
  type?: string | null
}

type ScheduleRow = {
  schedule_id: string | number
  class_id?: string | number | null
  team_id?: string | number | null
  day_of_week?: string | number | null
  start_time?: string | null
  end_time?: string | null
  Classes?: ClassRow | ClassRow[] | null
}

type EnrollmentRow = ParentEnrollmentPaymentRow & {
  enrollment_id: string | number
  athlete_id?: string | number | null
  class_id?: string | number | null
  schedule_id?: string | number | null
  current_period_end?: string | null
  ClassSchedules?: ScheduleRow | ScheduleRow[] | null
}

type CheerEnrollmentRow = ParentEnrollmentPaymentRow & {
  enrollment_id: string | number
  athlete_id?: string | number | null
  team_id?: string | number | null
  schedule_id?: string | number | null
  current_period_end?: string | null
}

type CheerTeamRow = {
  team_id: string | number
  team_name?: string | null
}

function firstRelation<T>(value: T | T[] | null | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function stringId(value: string | number | null | undefined) {
  return value === null || value === undefined ? null : String(value)
}

function formatScheduleLabel(schedule: ScheduleRow | null | undefined) {
  return schedule
    ? `${formatDay(schedule.day_of_week)} ${formatLocalTime(schedule.start_time)} - ${formatLocalTime(schedule.end_time)}`
    : null
}

async function readRows<T>(
  table: string,
  key: string,
  select: string,
  fallback?: string,
  excludeStatuses?: string[]
) {
  const supabase = createAdminClient()
  const read = (selection: string) => fetchAllRows<T>((from, to) => {
    let query = supabase.from(table)
      .select(selection, { count: from === 0 ? "exact" : undefined })

    // Only current enrollments appear in the customer list. SQL NOT IN never
    // matches NULL, so keep rows without a status explicitly, as the
    // isCurrentParentEnrollment check below does.
    if (excludeStatuses?.length) {
      query = query.or(`status.is.null,status.not.in.(${excludeStatuses.join(",")})`)
    }

    return query.order(key, { ascending: true }).range(from, to)
  })

  try {
    return await read(select)
  } catch (error) {
    if (!fallback || !isSchemaCompatibilityError(error)) {
      throw error
    }
    return read(fallback)
  }
}

function groupByAthlete<T extends { athlete_id?: string | number | null }>(rows: T[]) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const athleteId = stringId(row.athlete_id)
    if (athleteId !== null) {
      const group = groups.get(athleteId) ?? []
      group.push(row)
      groups.set(athleteId, group)
    }
  }
  return groups
}

const parentColumns =
  "parent_id,user_id,first_name,last_name,phone,email,address,city,state,zip_code,balance,stripe_customer_id"
const classEnrollmentFallbackColumns =
  "enrollment_id,athlete_id,class_id,schedule_id,status,subscription_status,stripe_subscription_id,current_period_end"
const classEnrollmentColumns = `${classEnrollmentFallbackColumns},payment_status`
const cheerEnrollmentColumns =
  "enrollment_id,athlete_id,team_id,schedule_id,status,payment_status,subscription_status,tuition_subscription_id,fee_subscription_id,current_period_end"
const inactiveStatuses = ["denied", "canceled", "cancelled"]
const maxPageSize = 100

function readPositiveInt(value: string | null, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function getFamilyName(parent: ParentRow) {
  return [parent.first_name, parent.last_name].filter(Boolean).join(" ") || `Family #${parent.parent_id}`
}

function getCustomerSearchText(parent: ParentRow) {
  return [
    parent.parent_id, parent.user_id, parent.first_name, parent.last_name, parent.email,
    parent.phone, parent.address, parent.city, parent.state, parent.zip_code,
    parent.balance, parent.stripe_customer_id,
    ...(parent.athletes ?? []).flatMap((athlete) => [
      athlete.athleteId, athlete.firstName, athlete.lastName, athlete.dob, athlete.shirtSize,
    ]),
    ...getCustomerEnrollments(parent.athletes).flatMap((enrollment) => [
      enrollment.enrollmentId, enrollment.programName, enrollment.scheduleLabel,
      enrollment.status, enrollment.paymentStatus,
      enrollmentPaymentStatusDetails[enrollment.paymentStatus].label,
    ]),
  ]
    .filter((value) => value !== null && value !== undefined && value !== "")
    .join(" ")
}

/**
 * Customer accounts with their current enrollments. Search, the payment and
 * program filters, and paging run here so the browser only receives one page.
 * `export=1` returns every match (for CSV export).
 */
export async function GET(request: NextRequest) {
  try {
    requireAdminSession(await getAccountSession())
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
  }

  try {
    const [parents, athletes, enrollmentRows, cheerRows, classes, teams, cheerSchedules, familyLinks, classEnds, cheerEnds] = await Promise.all([
      readRows<ParentRow>("Parents", "parent_id", parentColumns),
      readRows<AthleteRow>("Athletes", "athlete_id", "athlete_id,parent_id,user_id,first_name,last_name,dob,shirt_size", "athlete_id,parent_id,first_name,last_name,dob,shirt_size"),
      readRows<EnrollmentRow>("Enrollments", "enrollment_id", `${classEnrollmentColumns},ClassSchedules(schedule_id,class_id,day_of_week,start_time,end_time,Classes(class_id,class_name,type))`, classEnrollmentFallbackColumns, inactiveStatuses),
      readRows<CheerEnrollmentRow>("CheerEnrollments", "enrollment_id", cheerEnrollmentColumns, "*", inactiveStatuses),
      readRows<ClassRow>("Classes", "class_id", "class_id,class_name,type"),
      readRows<CheerTeamRow>("CheerTeams", "team_id", "team_id,team_name"),
      readRows<ScheduleRow>("CheerSchedules", "schedule_id", "schedule_id,team_id,day_of_week,start_time,end_time"),
      // The list is still useful without these links, so never fail it for them.
      readRows<AuthorizedAccountRow>("AuthorizedAccounts", "account_id", "account_id,authorized_user_id,primary_user_id").catch((error) => {
        console.error("Authorized accounts could not be loaded for the customer list", error)
        return []
      }),
      fetchScheduledEnds("class"),
      fetchScheduledEnds("cheer"),
    ])

    const enrollmentsByAthlete = groupByAthlete(enrollmentRows.filter(isCurrentParentEnrollment))
    const cheerByAthlete = groupByAthlete(cheerRows.filter(isCurrentParentEnrollment))
    const classesById = new Map(classes.map((record) => [String(record.class_id), record]))
    const teamsById = new Map(teams.map((team) => [String(team.team_id), team]))
    const schedulesById = new Map(cheerSchedules.map((schedule) => [String(schedule.schedule_id), schedule]))
    const athletesByParent = new Map<string, ParentAthleteSummary[]>()
    // Older athletes may only carry the family's user ID. Attach them too so
    // their enrollments are not missing from the payment overview.
    const parentIdsByUser = new Map(parents.flatMap((parent) =>
      parent.user_id ? [[parent.user_id, String(parent.parent_id)] as const] : []))

    for (const athlete of athletes) {
      const parentId = stringId(athlete.parent_id) ?? parentIdsByUser.get(athlete.user_id ?? "") ?? null
      if (parentId === null) continue
      const athleteId = String(athlete.athlete_id)
      const cheerEnrollments = (cheerByAthlete.get(athleteId) ?? []).map((enrollment) => {
        const teamId = stringId(enrollment.team_id)
        const scheduleId = stringId(enrollment.schedule_id)
        return {
          enrollmentId: String(enrollment.enrollment_id),
          teamId,
          teamName: teamsById.get(teamId ?? "")?.team_name ?? (teamId === null ? "Unassigned cheer team" : `Cheer team #${teamId}`),
          scheduleId,
          scheduleLabel: formatScheduleLabel(schedulesById.get(scheduleId ?? "")),
          status: enrollment.status ?? "unknown",
          paymentStatus: getEnrollmentPaymentStatus(enrollment, "cheer"),
          subscriptionStatus: enrollment.subscription_status ?? null,
          currentPeriodEnd: enrollment.current_period_end ?? null,
          subscriptionEndsAt: cheerEnds?.get(String(enrollment.enrollment_id)) ?? null,
        }
      })
      const enrollments = (enrollmentsByAthlete.get(athleteId) ?? []).map((enrollment) => {
        const schedule = firstRelation(enrollment.ClassSchedules)
        const classId = stringId(schedule?.class_id ?? enrollment.class_id)
        const classRecord = firstRelation(schedule?.Classes) ?? classesById.get(classId ?? "")
        return {
          enrollmentId: String(enrollment.enrollment_id),
          scheduleId: stringId(enrollment.schedule_id),
          classId,
          className: classRecord?.class_name ?? (classId === null ? "Unassigned class" : `Class #${classId}`),
          classType: classRecord?.type ?? null,
          scheduleLabel: formatScheduleLabel(schedule),
          status: enrollment.status ?? "unknown",
          paymentStatus: getEnrollmentPaymentStatus(enrollment, "class", cheerEnrollments.some(isClassPaymentWaiverCheerEnrollment)),
          subscriptionStatus: enrollment.subscription_status ?? null,
          currentPeriodEnd: enrollment.current_period_end ?? null,
          subscriptionEndsAt: classEnds?.get(String(enrollment.enrollment_id)) ?? null,
        }
      })
      const summary: ParentAthleteSummary = {
        athleteId,
        firstName: athlete.first_name ?? null,
        lastName: athlete.last_name ?? null,
        dob: athlete.dob ?? null,
        shirtSize: athlete.shirt_size ?? null,
        enrollments,
        cheerEnrollments,
      }
      const group = athletesByParent.get(parentId) ?? []
      group.push(summary)
      athletesByParent.set(parentId, group)
    }

    const parentsByUser = new Map(parents.flatMap((parent) => parent.user_id ? [[parent.user_id, parent] as const] : []))
    const linkedFamilyByUser = new Map(familyLinks.flatMap((link) => {
      const primary = parentsByUser.get(link.primary_user_id)
      return primary ? [[link.authorized_user_id, { parentId: String(primary.parent_id), name: getFamilyName(primary) }] as const] : []
    }))

    for (const parent of parents) {
      parent.linkedFamily = linkedFamilyByUser.get(parent.user_id ?? "") ?? null
      parent.phone = parent.phone ? formatPhoneNumber(parent.phone) : parent.phone
      parent.balance = typeof parent.balance === "number" ? `$${parent.balance.toFixed(2)}` : parent.balance || "$0.00"
      parent.athletes = (athletesByParent.get(String(parent.parent_id)) ?? [])
        .sort((a, b) => (a.firstName ?? "").localeCompare(b.firstName ?? ""))
    }

    parents.sort((a, b) =>
      String(a.last_name ?? "").localeCompare(String(b.last_name ?? "")) ||
      String(a.first_name ?? "").localeCompare(String(b.first_name ?? "")))

    const params = request.nextUrl.searchParams
    const search = (params.get("q") ?? "").slice(0, 200)
    const paymentFilter = parseCustomerPaymentFilter(params.get("payment"))
    const requestedProgram = parseCustomerProgramFilter(params.get("program"))
    const enrollmentsByParent = new Map(parents.map((parent) =>
      [String(parent.parent_id), getCustomerEnrollments(parent.athletes)]))
    const programOptions = getProgramOptions([...enrollmentsByParent.values()].flat())
    const program = programOptions.some((option) => option.value === requestedProgram) ? requestedProgram : "all"

    // Scope each family to the selected program, then derive its payment
    // status from that scope.
    const scoped = parents.flatMap((parent) => {
      const enrollments = (enrollmentsByParent.get(String(parent.parent_id)) ?? [])
        .filter((enrollment) => matchesProgramFilter(enrollment, program))
      if (program !== "all" && !enrollments.length) return []
      return [{
        ...parent,
        payment: { status: getParentPaymentStatus(enrollments.map((enrollment) => enrollment.paymentStatus)), enrollments },
      }]
    })
    const searched = search.trim()
      ? scoped.filter((parent) => matchesSearchQuery(getCustomerSearchText(parent), search))
      : scoped
    // An authorized account's enrollments are on its family's record, so it is
    // not a customer without enrollments.
    const matchesPayment = (parent: (typeof scoped)[number], filter: CustomerPaymentFilter) =>
      !(filter === "no_enrollments" && parent.linkedFamily) && matchesPaymentFilter(parent.payment.enrollments, filter)
    const summaryCounts = Object.fromEntries(CUSTOMER_PAYMENT_FILTERS.map((filter) => {
      const matches = searched.filter((parent) => matchesPayment(parent, filter))
      return [filter, {
        families: matches.length,
        enrollments: matches.flatMap((parent) => parent.payment.enrollments)
          .filter((enrollment) => isPaymentFilterMatch(enrollment, filter)).length,
      }]
    })) as Record<CustomerPaymentFilter, { families: number; enrollments: number }>
    const matched = searched.filter((parent) => matchesPayment(parent, paymentFilter))
    const exportAll = params.get("export") === "1"
    const pageSize = Math.min(readPositiveInt(params.get("pageSize"), 25), maxPageSize)
    const pageCount = Math.max(1, Math.ceil(matched.length / pageSize))
    const page = Math.min(readPositiveInt(params.get("page"), 1), pageCount)

    return NextResponse.json({
      parents: exportAll ? matched : matched.slice((page - 1) * pageSize, page * pageSize),
      total: parents.length,
      matched: matched.length,
      page,
      pageSize,
      pageCount,
      program,
      programOptions,
      summaryCounts,
    })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load parent enrollments." }, { status: 500 })
  }
}
