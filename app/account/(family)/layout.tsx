import { FamilyTabs } from "@/components/account/parent/family_tabs"
import { getAccountSession } from "@/lib/account/auth"

/**
 * The account home and the family pages. A shared layout keeps the tabs in
 * place, and usable, while the next page loads.
 */
export default async function FamilyAccountLayout({ children }: { children: React.ReactNode }) {
  const session = await getAccountSession()

  if (!session?.isParent) return children

  return (
    <div>
      <FamilyTabs isStaff={session.isOwner || session.isAdmin || session.isCoach} />
      {children}
    </div>
  )
}
