import { getParentDashboardData } from "@/lib/account/data"
import {
  buildCalendarFeed,
  findFamilyUserIdByFeedToken,
} from "@/lib/account/calendar-feed"
import { getDateKeyInTimeZone } from "@/lib/date_keys"

// Calendar apps poll this private link without a session; the unguessable
// token in the path is the credential. A reset in the dashboard revokes it.
const feedDaysAhead = 180

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token: rawToken } = await params
  const token = rawToken.replace(/\.ics$/i, "")
  const familyUserId = await findFamilyUserIdByFeedToken(token)

  if (!familyUserId) {
    return new Response("Calendar not found.", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    })
  }

  const todayDateKey = getDateKeyInTimeZone()
  const { calendar } = await getParentDashboardData(familyUserId, todayDateKey, {
    daysAhead: feedDaysAhead,
  })
  const body = buildCalendarFeed({
    sessions: calendar.sessions,
    calendarName: "Fusion LCC family schedule",
    host: new URL(request.url).hostname,
  })

  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="fusion-family-schedule.ics"',
      "Cache-Control": "private, max-age=900",
      "X-Robots-Tag": "noindex",
    },
  })
}
