import type { LucideIcon } from "lucide-react"
import { Mail, MapPin, Phone, Plus } from "lucide-react"
import type { Metadata } from "next"

import { requireParentAccountSession } from "@/app/account/_lib/route-guards"
import AthleteCardList from "@/components/account/athletes/athlete_card"
import ManageAthleteCard from "@/components/account/athletes/manage_athlete"
import { AuthorizedAccounts } from "@/components/account/authorized_accounts"
import { AccountDashboardFrame, DashboardHeader } from "@/components/account/dashboard_navigation"
import ManageAccountCard from "@/components/account/manage_account"
import { FamilyAccessNote } from "@/components/account/parent/family_access_note"
import { ParentEnrollments } from "@/components/account/parent_enrollments"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatPhoneNumber } from "@/functions/shared_functions"
import { getFamilyAttendanceSummaries } from "@/lib/account/attendance-data"
import { getParentForUser, hasFamilyPermission } from "@/lib/account/auth"
import { getAuthorizedAccounts } from "@/lib/account/authorized-accounts"
import { fetchParentEnrollmentData } from "@/lib/account/data"
import type { ParentRecord } from "@/lib/account/types"
import { getFamilyContract } from "@/lib/cheer/contracts"
import { createAdminClient } from "@/lib/supabase/admin"

export const metadata: Metadata = { title: "Family" }

function formatParentName(parent: ParentRecord | null) {
  return [parent?.first_name, parent?.last_name].filter(Boolean).join(" ") || "Family profile"
}

function formatParentAddress(parent: ParentRecord | null) {
  const cityState = [parent?.city, parent?.state].filter(Boolean).join(", ")
  const secondLine = [cityState, parent?.zip_code].filter(Boolean).join(" ")

  return [parent?.address, secondLine].filter(Boolean).join(", ")
}

function ContactTile({
  icon: Icon,
  label,
  value,
  className,
}: {
  icon: LucideIcon
  label: string
  value: string
  className?: string
}) {
  return (
    <div className={`flex items-center gap-2 rounded-lg border bg-background p-3 ${className ?? ""}`}>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="truncate text-sm font-medium">{value}</div>
      </div>
    </div>
  )
}

export default async function FamilyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireParentAccountSession()
  const query = await searchParams
  const primaryUserId = session.primaryUserId ?? session.userId
  const canManage = hasFamilyPermission(session, "manage")
  const [parent, authorizedAccounts, athletesResult, enrollmentData, attendance] = await Promise.all([
    getParentForUser(primaryUserId),
    getAuthorizedAccounts(),
    createAdminClient()
      .from("Athletes")
      .select("athlete_id, first_name, last_name, dob, phone, shirt_size, gender")
      .eq("user_id", primaryUserId)
      .order("last_name", { ascending: true })
      .order("first_name", { ascending: true }),
    fetchParentEnrollmentData(primaryUserId),
    getFamilyAttendanceSummaries(primaryUserId).catch((error) => {
      console.error("Family attendance could not be loaded", error)
      return null
    }),
  ])

  if (athletesResult.error) {
    throw new Error(athletesResult.error.message)
  }

  const athletes = (athletesResult.data ?? []).map((athlete) => ({
    ...athlete,
    athlete_id: Number(athlete.athlete_id),
  }))
  const contract = await getFamilyContract(
    enrollmentData.athletes.flatMap((athlete) => athlete.cheerEnrollments)
  ).catch((error) => {
    console.error("The cheer contract could not be loaded", error)
    return null
  })

  return (
    <AccountDashboardFrame>
      <DashboardHeader
        title="Family"
        description="Your athletes, their enrollments, and who can use this account."
      />
      {query.checkout === "canceled" ? (
        <p
          role="status"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200"
        >
          Checkout was canceled and no payment was made. You can pay for an
          approved enrollment at any time from the Enrollments section below.
        </p>
      ) : null}
      <FamilyAccessNote session={session} />

      <div className="grid min-w-0 grid-cols-1 items-start gap-6 md:grid-cols-2">
        <section id="athletes" className="min-w-0 scroll-mt-36 space-y-3" aria-labelledby="athletes-heading">
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
            <h2 id="athletes-heading" className="text-xl font-bold text-foreground">Athletes</h2>
            {canManage ? (
              <ManageAthleteCard
                icon={
                  <>
                    <Plus className="size-4" />
                    Add athlete
                  </>
                }
              />
            ) : null}
          </div>
          {athletes.length ? (
            <AthleteCardList athletes={athletes} attendance={attendance ?? undefined} canEdit={canManage} />
          ) : (
            <Card className="rounded-lg border-dashed bg-white dark:bg-black">
              <CardContent className="py-8 text-sm text-muted-foreground">
                Add an athlete before requesting a class.
              </CardContent>
            </Card>
          )}
        </section>

        <section id="enrollments" className="min-w-0 scroll-mt-36 space-y-3" aria-labelledby="enrollments-heading">
          <div className="flex min-h-8 items-center">
            <h2 id="enrollments-heading" className="text-xl font-bold text-foreground">Enrollments</h2>
          </div>
          <ParentEnrollments
            athletes={enrollmentData.athletes}
            classOptions={enrollmentData.classOptions}
            contract={contract}
            reviewContractFor={typeof query.contract === "string" ? query.contract : undefined}
            canPay={hasFamilyPermission(session, "pay")}
            canManage={canManage}
          />
        </section>
      </div>

      <section id="family-profile" className="scroll-mt-36" aria-labelledby="family-profile-title">
        <Card className="w-full rounded-lg bg-white dark:bg-black">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-xl font-semibold">
                <h2 id="family-profile-title">Family profile &amp; access</h2>
              </CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Contact details for the primary account and who else can sign in to this family.
              </p>
            </div>
            {parent && canManage ? (
              <ManageAccountCard
                phone={parent.phone ?? undefined}
                address={parent.address ?? undefined}
                city={parent.city ?? undefined}
                state={parent.state ?? undefined}
                zip_code={parent.zip_code ?? undefined}
              />
            ) : null}
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-muted-foreground">Primary account owner</h3>
                <p className="mt-1 text-lg font-semibold">{formatParentName(parent)}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <ContactTile
                  icon={Phone}
                  label="Phone"
                  value={parent?.phone ? formatPhoneNumber(String(parent.phone)) : "Not provided"}
                />
                <ContactTile icon={Mail} label="Email" value={parent?.email ?? "Not provided"} />
                <ContactTile icon={MapPin} label="Address" value={formatParentAddress(parent) || "Not provided"} className="sm:col-span-2" />
              </div>
            </div>
            <AuthorizedAccounts accounts={authorizedAccounts} canManage={primaryUserId === session.userId} />
          </CardContent>
        </Card>
      </section>
    </AccountDashboardFrame>
  )
}
