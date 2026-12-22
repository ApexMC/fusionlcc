import "server-only"

import { fetchAllRows, DatabaseReadError } from "@/lib/account/pagination"
import { isMissingTableError } from "@/lib/account/schema-errors"
import type { CheerEnrollmentDisplayRecord } from "@/lib/account/types"
import { parseContractContent, type ContractContent } from "@/lib/cheer/contract-content"
import { defaultContractContent } from "@/lib/cheer/default-contract"
import { createAdminClient } from "@/lib/supabase/admin"

export const contractMigrationNotice =
  "Apply migrations/20261210_cheer_contract.sql to edit the contract and record signature details."

export type ContractVersionSummary = {
  versionId: string
  versionNumber: number
  status: "draft" | "published"
  requiresSignature: boolean
  changeSummary: string | null
  revision: number
  updatedBy: string | null
  updatedAt: string | null
  publishedBy: string | null
  publishedAt: string | null
}

export type ContractVersion = ContractVersionSummary & { content: ContractContent }

export type ContractSignature = {
  enrollmentId: string
  versionId: string
  versionNumber: number
  /** Null for contracts signed before these details were recorded. */
  signerName: string | null
  signedAt: string | null
}

/** The contract a family reads and signs. */
export type FamilyContract = {
  current: {
    /** Null until the migration runs and the built-in text is still in use. */
    versionId: string | null
    versionNumber: number
    content: ContractContent
  }
  /** What changed in each version published since this family's oldest signature. */
  changes: { versionNumber: number; summary: string }[]
  /** Each enrollment's most recent signature. */
  signatures: Record<string, ContractSignature>
  /** Older versions this family signed, by version ID. */
  signedVersions: Record<string, ContractContent>
}

type VersionSummaryRow = {
  version_id: string
  version_number: number
  status: "draft" | "published"
  requires_signature: boolean
  change_summary: string | null
  revision: number
  updated_by: string | null
  updated_at: string | null
  published_by: string | null
  published_at: string | null
}

type VersionRow = VersionSummaryRow & { content: unknown }

type SignatureRow = {
  enrollment_id: string
  version_id: string
  signer_name: string | null
  signed_at: string | null
}

const summaryColumns =
  "version_id,version_number,status,requires_signature,change_summary,revision,updated_by,updated_at,published_by,published_at"
const versionColumns = `${summaryColumns},content`
const signatureColumns = "enrollment_id,version_id,signer_name,signed_at"

function toSummary(row: VersionSummaryRow): ContractVersionSummary {
  return {
    versionId: row.version_id,
    versionNumber: row.version_number,
    status: row.status,
    requiresSignature: row.requires_signature,
    changeSummary: row.change_summary,
    revision: row.revision,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
    publishedBy: row.published_by,
    publishedAt: row.published_at,
  }
}

function toVersion(row: VersionRow): ContractVersion {
  const { content, error } = parseContractContent(row.content)
  if (error !== null) {
    throw new Error(`Cheer contract version ${row.version_number} could not be read: ${error}`)
  }
  return { ...toSummary(row), content }
}

/** Keeps each enrollment's signature for the newest version it signed. */
function latestSignatures(rows: SignatureRow[], versionNumberById: Map<string, number>) {
  const signatures = new Map<string, ContractSignature>()

  for (const row of rows) {
    const versionNumber = versionNumberById.get(row.version_id) ?? 0
    const existing = signatures.get(row.enrollment_id)
    if (existing && existing.versionNumber >= versionNumber) continue
    signatures.set(row.enrollment_id, {
      enrollmentId: row.enrollment_id,
      versionId: row.version_id,
      versionNumber,
      signerName: row.signer_name,
      signedAt: row.signed_at,
    })
  }

  return signatures
}

/** The published contract in use, or null before the migration runs. */
export async function getPublishedContract(): Promise<ContractVersion | null> {
  const { data, error } = await createAdminClient()
    .from("CheerContractVersions")
    .select(versionColumns)
    .eq("status", "published")
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle<VersionRow>()

  if (error) {
    if (isMissingTableError(error)) return null
    throw new Error(error.message)
  }

  return data ? toVersion(data) : null
}

export async function getContractDraft(): Promise<ContractVersion | null> {
  const { data, error } = await createAdminClient()
    .from("CheerContractVersions")
    .select(versionColumns)
    .eq("status", "draft")
    .maybeSingle<VersionRow>()

  if (error) {
    if (isMissingTableError(error)) return null
    throw new Error(error.message)
  }

  return data ? toVersion(data) : null
}

/** A published version by ID, for viewing what families signed. */
export async function getContractVersion(versionId: string): Promise<ContractVersion | null> {
  const { data, error } = await createAdminClient()
    .from("CheerContractVersions")
    .select(versionColumns)
    .eq("version_id", versionId)
    .eq("status", "published")
    .maybeSingle<VersionRow>()

  if (error) {
    if (isMissingTableError(error)) return null
    throw new Error(error.message)
  }

  return data ? toVersion(data) : null
}

/** Every version, newest first. `available` is false before the migration. */
export async function getContractVersions(): Promise<{
  available: boolean
  versions: ContractVersionSummary[]
}> {
  const { data, error } = await createAdminClient()
    .from("CheerContractVersions")
    .select(summaryColumns)
    .order("version_number", { ascending: false })

  if (error) {
    if (isMissingTableError(error)) return { available: false, versions: [] }
    throw new Error(error.message)
  }

  const versions = ((data ?? []) as VersionSummaryRow[]).map(toSummary)
  return { available: versions.some((version) => version.status === "published"), versions }
}

/** All recorded signatures: the latest per enrollment, and totals per version. */
export async function getContractSignatures(versions: ContractVersionSummary[]) {
  const supabase = createAdminClient()
  let rows: SignatureRow[]

  try {
    rows = await fetchAllRows<SignatureRow>((from, to) =>
      supabase
        .from("CheerContractSignatures")
        .select(signatureColumns, { count: from === 0 ? "exact" : undefined })
        .order("signature_id", { ascending: true })
        .range(from, to)
    )
  } catch (error) {
    if (!(error instanceof DatabaseReadError) || !isMissingTableError(error)) throw error
    rows = []
  }

  const countByVersion = new Map<string, number>()
  for (const row of rows) {
    countByVersion.set(row.version_id, (countByVersion.get(row.version_id) ?? 0) + 1)
  }

  return {
    byEnrollment: latestSignatures(
      rows,
      new Map(versions.map((version) => [version.versionId, version.versionNumber]))
    ),
    countByVersion,
  }
}

const builtInContract: FamilyContract = {
  current: { versionId: null, versionNumber: 1, content: defaultContractContent },
  changes: [],
  signatures: {},
  signedVersions: {},
}

/**
 * Cheer enrollments whose contract can be signed. Keep in step with the
 * sign_cheer_contract and publish functions in the database, which only accept
 * these statuses.
 */
export const contractEnrollmentStatuses: ReadonlySet<string> = new Set(["approved", "active"])

/**
 * The contract for a family's cheer enrollments, or null when none of them
 * can be signed or viewed yet. The caller must pass only that family's own
 * enrollments.
 */
export async function getFamilyContract(
  enrollments: CheerEnrollmentDisplayRecord[]
): Promise<FamilyContract | null> {
  const enrollmentIds = enrollments
    .filter((enrollment) => contractEnrollmentStatuses.has(enrollment.status.trim().toLowerCase()))
    .map((enrollment) => enrollment.enrollmentId)

  if (!enrollmentIds.length) return null

  const supabase = createAdminClient()
  const [current, signatureResult] = await Promise.all([
    getPublishedContract(),
    supabase.from("CheerContractSignatures").select(signatureColumns).in("enrollment_id", enrollmentIds),
  ])

  if (!current) return builtInContract
  if (signatureResult.error) throw new Error(signatureResult.error.message)

  const signatureRows = (signatureResult.data ?? []) as SignatureRow[]
  const olderVersionIds = Array.from(
    new Set(signatureRows.map((row) => row.version_id).filter((id) => id !== current.versionId))
  )
  let olderVersions: ContractVersion[] = []
  let changes: FamilyContract["changes"] = []

  if (olderVersionIds.length) {
    const [olderResult, { versions }] = await Promise.all([
      supabase.from("CheerContractVersions").select(versionColumns).in("version_id", olderVersionIds),
      getContractVersions(),
    ])
    if (olderResult.error) throw new Error(olderResult.error.message)
    olderVersions = ((olderResult.data ?? []) as VersionRow[]).map(toVersion)

    const oldestSigned = Math.min(...olderVersions.map((version) => version.versionNumber))
    changes = versions.flatMap(({ status, versionNumber, changeSummary }) =>
      status === "published" && versionNumber > oldestSigned && changeSummary
        ? [{ versionNumber, summary: changeSummary }]
        : []
    )
  }

  const signatures = latestSignatures(
    signatureRows,
    new Map([current, ...olderVersions].map((version) => [version.versionId, version.versionNumber]))
  )
  const signedVersionIds = new Set(Array.from(signatures.values(), (signature) => signature.versionId))

  return {
    current: {
      versionId: current.versionId,
      versionNumber: current.versionNumber,
      content: current.content,
    },
    changes,
    signatures: Object.fromEntries(signatures),
    signedVersions: Object.fromEntries(
      olderVersions
        .filter((version) => signedVersionIds.has(version.versionId))
        .map((version) => [version.versionId, version.content])
    ),
  }
}

export type SignContractResult = "signed" | "outdated" | "unavailable"

/**
 * Records a signature for the version the family read. Callers must check
 * that the signer may act for this enrollment first.
 */
export async function recordContractSignature({
  enrollmentId,
  versionId,
  signerUserId,
  signerName,
}: {
  enrollmentId: string
  versionId: string | null
  signerUserId: string
  signerName: string
}): Promise<SignContractResult> {
  const supabase = createAdminClient()

  if (versionId === null) {
    // The family read the built-in text. Once versions exist, they must read
    // the published one instead.
    if (await getPublishedContract()) return "outdated"

    const { data, error } = await supabase
      .from("CheerEnrollments")
      .update({ contract_signed: true })
      .eq("enrollment_id", enrollmentId)
      .select("enrollment_id")
      .maybeSingle()
    if (error) throw new Error(error.message)
    return data ? "signed" : "unavailable"
  }

  const { data, error } = await supabase.rpc("sign_cheer_contract", {
    p_enrollment_id: enrollmentId,
    p_version_id: versionId,
    p_signer_user_id: signerUserId,
    p_signer_name: signerName,
  })

  if (error) throw new Error(error.message)
  if (data !== "signed" && data !== "outdated" && data !== "unavailable") {
    throw new Error("The signature could not be confirmed. Refresh the page and try again.")
  }
  return data
}
