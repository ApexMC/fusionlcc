import { requireAdminOwnerAccountSession } from "@/app/account/_lib/route-guards"
import { AnnouncementManager } from "@/components/account/admin/announcement_manager"
import { FamilyMessageComposer } from "@/components/account/admin/family_message_composer"
import {
  AccountDashboardFrame,
  AccountSectionHeader,
} from "@/components/account/dashboard_navigation"
import { adminDashboardRoutes } from "@/components/account/dashboard_routes"
import { getAudienceOptions } from "@/lib/account/family-audiences"
import { getAnnouncements } from "@/lib/announcements"

export default async function AdminAnnouncementsPage() {
  await requireAdminOwnerAccountSession()

  const [announcements, audiences] = await Promise.all([getAnnouncements(), getAudienceOptions()])
  const route = adminDashboardRoutes.announcements

  return (
    <AccountDashboardFrame className="max-w-5xl">
      <AccountSectionHeader
        title={route.title}
        description="Control the site-wide banner and email groups of families."
        icon={route.icon}
        backLabel="Dashboard"
      />
      <AnnouncementManager announcements={announcements} />
      <FamilyMessageComposer audiences={audiences} />
    </AccountDashboardFrame>
  )
}
