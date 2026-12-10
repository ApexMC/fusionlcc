"use server"

import {
  FamilyPermissionError,
  getAccountSession,
  requireFamilyPermission,
} from "@/lib/account/auth"
import {
  CalendarFeedUnavailableError,
  getOrCreateCalendarFeedToken,
} from "@/lib/account/calendar-feed"
import { getConfiguredSiteUrl } from "@/lib/site_url"

type FeedResult =
  | { ok: true; url: string; message: string }
  | { ok: false; message: string }

function feedUrl(token: string) {
  return `${getConfiguredSiteUrl() ?? "https://fusionlcc.com"}/api/calendar/${token}.ics`
}

async function loadFeed(rotate: boolean): Promise<FeedResult> {
  try {
    const session = await getAccountSession()
    if (!session?.isParent) return { ok: false, message: "Parent access is required." }
    // Anyone in the family may read the schedule; only full access may revoke a link.
    if (rotate) requireFamilyPermission(session, "manage")

    const token = await getOrCreateCalendarFeedToken(session.primaryUserId ?? session.userId, rotate)
    return {
      ok: true,
      url: feedUrl(token),
      message: rotate
        ? "A new link was created. Calendars using the old link stop updating."
        : "Calendar link ready.",
    }
  } catch (error) {
    if (error instanceof FamilyPermissionError || error instanceof CalendarFeedUnavailableError) {
      return { ok: false, message: error.message }
    }
    return { ok: false, message: error instanceof Error ? error.message : "The calendar link could not be loaded." }
  }
}

export async function getCalendarFeedLink() {
  return loadFeed(false)
}

export async function resetCalendarFeedLink() {
  return loadFeed(true)
}
