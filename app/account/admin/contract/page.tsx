import Link from "next/link"
import { FilePenLine } from "lucide-react"
import { notFound } from "next/navigation"

import { countLabel } from "@/app/account/_lib/dashboard-format"
import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import {
  ContractSignatures,
  type ContractSignatureRow,
} from "@/components/account/admin/cheer_contract/contract_signatures"
import { EditContractButton } from "@/components/account/admin/cheer_contract/edit_contract_button"
import { CheerContractContent } from "@/components/account/cheer_contract_content"
import { AccountDashboardFrame, AccountSectionHeader } from "@/components/account/dashboard_navigation"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getAdminCheerEnrollments } from "@/lib/account/data"
import { fetchCheerEnrollments } from "@/lib/account/data/fetchers"
import { rosterEnrollmentStatuses } from "@/lib/account/data/shared"
import { fetchCoachProfiles } from "@/lib/account/data/time-clock"
import {
  contractMigrationNotice,
  getContractSignatures,
  getContractVersion,
  getContractVersions,
  getPublishedContract,
  type ContractVersionSummary,
} from "@/lib/cheer/contracts"
import { defaultContractContent } from "@/lib/cheer/default-contract"
import { organizationTimeZone } from "@/lib/date_keys"

const contractHref = adminDashboardRoutes.contract.href
const views = [
  { value: "contract", label: "Contract" },
  { value: "signatures", label: "Signatures" },
  { value: "history", label: "Version history" },
] as const

const versionIdPattern = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function formatWhen(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value))
}

type Names = Awaited<ReturnType<typeof fetchCoachProfiles>>

function describeChange(verb: string, at: string | null, by: string | null, names: Names) {
  const name = by ? names.get(by)?.coachName : null
  return [verb, at ? formatWhen(at) : null, name ? `by ${name}` : null].filter(Boolean).join(" ")
}

async function getSignatureRows(versions: ContractVersionSummary[]): Promise<ContractSignatureRow[]> {
  const [enrollments, { byEnrollment }] = await Promise.all([
    getAdminCheerEnrollments(),
    getContractSignatures(versions),
  ])

  return enrollments
    .map((enrollment) => ({
      enrollmentId: enrollment.enrollmentId,
      athleteName: enrollment.athleteName,
      parentId: enrollment.parentId,
      parentName: enrollment.parentName,
      teamName: enrollment.teamName,
      status: enrollment.status,
      open: rosterEnrollmentStatuses.has(enrollment.status.trim().toLowerCase()),
      signed: enrollment.contractSigned,
      signature: byEnrollment.get(enrollment.enrollmentId) ?? null,
    }))
    // Ended enrollments only matter here when the family signed something.
    .filter((row) => row.open || row.signature)
    .sort((first, second) => first.athleteName.localeCompare(second.athleteName))
}

async function SignaturesView({ versions }: { versions: ContractVersionSummary[] }) {
  return <ContractSignatures rows={await getSignatureRows(versions)} />
}

async function HistoryView({ versions, names }: { versions: ContractVersionSummary[]; names: Names }) {
  const published = versions.filter((version) => version.status === "published")
  const { countByVersion } = await getContractSignatures(versions)

  return (
    <Card className="w-full bg-white dark:bg-black">
      <CardHeader>
        <CardTitle>Version history</CardTitle>
        <p className="text-sm leading-6 text-muted-foreground">
          Published versions never change, so each signature always points to the exact text that was signed.
        </p>
      </CardHeader>
      <CardContent>
        <ol className="divide-y">
          {published.map((version, index) => (
            <li
              key={version.versionId}
              className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">Version {version.versionNumber}</span>
                  {index === 0 ? <Badge variant="success">In use</Badge> : null}
                  {version.versionNumber > 1 ? (
                    <Badge variant="outline">
                      {version.requiresSignature ? "New signatures required" : "Signatures kept"}
                    </Badge>
                  ) : null}
                </div>
                {version.changeSummary ? (
                  <p className="text-sm whitespace-pre-line">{version.changeSummary}</p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  {version.publishedAt
                    ? `${describeChange("Published", version.publishedAt, version.publishedBy, names)} · `
                    : ""}
                  {countLabel(countByVersion.get(version.versionId) ?? 0, "signature")}
                </p>
              </div>
              <Button asChild variant="outline" size="sm" className="self-start">
                <Link href={`${contractHref}?version=${version.versionId}`}>View</Link>
              </Button>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}

export default async function AdminContractPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminOwnerAccountSession()

  const query = await searchParams
  const versionId = typeof query.version === "string" ? query.version : null
  if (versionId && !versionIdPattern.test(versionId)) notFound()
  const view = versionId ? "contract" : views.find((option) => option.value === query.view)?.value ?? "contract"

  const [published, selected, { available, versions }, roster] = await Promise.all([
    getPublishedContract(),
    versionId ? getContractVersion(versionId) : null,
    getContractVersions(),
    fetchCheerEnrollments({ statuses: Array.from(rosterEnrollmentStatuses) }),
  ])
  if (versionId && !selected) notFound()

  const draft = versions.find((version) => version.status === "draft")
  const names = await fetchCoachProfiles(
    [
      draft?.updatedBy,
      published?.publishedBy,
      ...(view === "history" ? versions.map((version) => version.publishedBy) : []),
    ].flatMap((id) => (id ? [id] : []))
  )
  const signedCount = roster.filter((enrollment) => enrollment.contract_signed === true).length
  const shown = selected ?? published
  const isOlderVersion = Boolean(selected && selected.versionId !== published?.versionId)
  const route = adminDashboardRoutes.contract

  return (
    <AccountDashboardFrame className="max-w-6xl">
      <AccountSectionHeader
        title={route.title}
        description={route.description}
        icon={route.icon}
        backLabel="Dashboard"
        actions={
          !available ? null : draft ? (
            <Button asChild>
              <Link href={`${contractHref}/edit`}>
                <FilePenLine />
                Continue editing
              </Link>
            </Button>
          ) : (
            <EditContractButton />
          )
        }
      />

      {!available ? (
        <p className="w-full rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
          This is the built-in contract, which can be viewed but not edited yet. {contractMigrationNotice}
        </p>
      ) : null}

      <div className="grid w-full gap-3 sm:grid-cols-2">
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Contract in use</div>
          <div className="mt-1 text-lg font-semibold">
            {published ? `Version ${published.versionNumber}` : "Original contract"}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {published?.publishedAt
              ? describeChange("Published", published.publishedAt, published.publishedBy, names)
              : "The original contract text"}
          </p>
          {draft ? (
            <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">
              Draft in progress, not visible to families.{" "}
              {describeChange("Last saved", draft.updatedAt, draft.updatedBy, names)}.
            </p>
          ) : null}
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Signed</div>
          <div className="mt-1 text-lg font-semibold">
            {signedCount} of {countLabel(roster.length, "enrollment")}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {roster.length === signedCount
              ? "Every approved and active cheer enrollment is signed."
              : `${countLabel(roster.length - signedCount, "approved or active enrollment")} still to sign.`}
          </p>
        </div>
      </div>

      <nav aria-label="Contract views" className="flex w-full flex-wrap gap-2">
        {views
          .filter((option) => available || option.value !== "history")
          .map((option) => (
            <Button key={option.value} asChild size="sm" variant={option.value === view ? "default" : "outline"}>
              <Link
                href={option.value === "contract" ? contractHref : `${contractHref}?view=${option.value}`}
                aria-current={option.value === view ? "page" : undefined}
              >
                {option.label}
              </Link>
            </Button>
          ))}
      </nav>

      {view === "signatures" ? <SignaturesView versions={versions} /> : null}
      {view === "history" ? <HistoryView versions={versions} names={names} /> : null}
      {view === "contract" ? (
        <>
          {isOlderVersion && selected ? (
            <div className="flex w-full flex-col gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between dark:text-amber-200">
              <p>
                You are viewing version {selected.versionNumber}, which is no longer in use.
              </p>
              <Button asChild variant="outline" size="sm">
                <Link href={contractHref}>View the current version</Link>
              </Button>
            </div>
          ) : null}
          <Card className="w-full bg-background">
            <CardContent>
              <CheerContractContent content={shown?.content ?? defaultContractContent} />
            </CardContent>
          </Card>
        </>
      ) : null}
    </AccountDashboardFrame>
  )
}
