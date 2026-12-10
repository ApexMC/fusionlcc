import { redirect } from "next/navigation"

import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import { ContractEditor } from "@/components/account/admin/cheer_contract/contract_editor"
import { AccountDashboardFrame, AccountSectionHeader } from "@/components/account/dashboard_navigation"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { fetchCheerEnrollments } from "@/lib/account/data/fetchers"
import { rosterEnrollmentStatuses } from "@/lib/account/data/shared"
import { getContractDraft, getPublishedContract } from "@/lib/cheer/contracts"

export default async function EditContractPage() {
  await requireAdminOwnerAccountSession()

  const route = adminDashboardRoutes.contract
  const [draft, published, roster] = await Promise.all([
    getContractDraft(),
    getPublishedContract(),
    fetchCheerEnrollments({ statuses: Array.from(rosterEnrollmentStatuses) }),
  ])

  if (!draft || !published) redirect(route.href)

  return (
    <AccountDashboardFrame className="max-w-[100rem]">
      <AccountSectionHeader
        title={`Edit contract: version ${draft.versionNumber}`}
        description="Changes save to a private draft. Families keep seeing the current contract until you publish."
        icon={route.icon}
        backHref={route.href}
        backLabel="Cheer Contract"
      />
      <ContractEditor
        key={draft.versionId}
        versionId={draft.versionId}
        versionNumber={draft.versionNumber}
        initialRevision={draft.revision}
        initialContent={draft.content}
        publishedContent={published.content}
        signedCount={roster.filter((enrollment) => enrollment.contract_signed === true).length}
      />
    </AccountDashboardFrame>
  )
}
