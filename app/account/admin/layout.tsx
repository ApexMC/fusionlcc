import { AdminMenu } from "@/components/account/admin/admin_menu"
import { getAccountSession } from "@/lib/account/auth"

/**
 * Keeps one menu across the admin pages. Each page still checks access itself;
 * this only avoids showing the menu to someone about to be turned away.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getAccountSession()

  if (!session?.isAdmin && !session?.isOwner) return children

  return (
    // The navbar and this menu both stay on screen, so anything else that
    // sticks to the top has to start below them.
    <div className="[--account-sticky-top:8rem]">
      <AdminMenu />
      {children}
    </div>
  )
}
