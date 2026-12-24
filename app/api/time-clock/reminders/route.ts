import { NextResponse } from "next/server"

import { formatTimeClockTime } from "@/lib/account/time_clock_presentation"
import { sendContactEmail } from "@/lib/contact/email"
import { clockOutReminderMessage } from "@/lib/contact/messages"
import { getAccountUrl } from "@/lib/site_url"
import { createAdminClient } from "@/lib/supabase/admin"

type DueReminder = {
  time_clock_id: string
  coach_user_id: string | null
  clock_in_at: string
}

// Raised by claim_clock_out_reminders when the token does not match.
const invalidTokenCode = "28000"

/**
 * Emails staff who are still clocked in after the day's last session. Called by
 * the remind-staff-to-clock-out database job, which decides who is due and
 * checks the token (see migrations/20261223_auto_clock_out.sql).
 */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1]

  if (!token) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 })
  }

  const supabase = createAdminClient()
  const { data, error } = await supabase.rpc("claim_clock_out_reminders", { p_token: token })

  if (error) {
    if (error.code === invalidTokenCode) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 })
    }

    console.error("Clock-out reminders could not be loaded.", error)
    return NextResponse.json({ error: "Reminders could not be loaded." }, { status: 500 })
  }

  const timeClockUrl = `${getAccountUrl()}/time-clock`
  const results = await Promise.all(
    ((data ?? []) as DueReminder[]).map(async (reminder) => {
      try {
        if (!reminder.coach_user_id) return false

        const { data: account, error: accountError } = await supabase.auth.admin.getUserById(
          reminder.coach_user_id
        )
        if (accountError) throw accountError
        // Without an address there is nothing to retry. Never fall back to the gym inbox.
        if (!account.user.email) return false

        await sendContactEmail({
          to: account.user.email,
          message: clockOutReminderMessage(formatTimeClockTime(reminder.clock_in_at), timeClockUrl),
        })
        return true
      } catch (sendError) {
        console.error("Clock-out reminder could not be sent.", sendError)
        // Clear the mark so the next run tries again.
        const { error: releaseError } = await supabase
          .from("CoachTimeClockEntries")
          .update({ clock_out_reminder_sent_at: null })
          .eq("time_clock_id", reminder.time_clock_id)
        if (releaseError) console.error("Clock-out reminder could not be reset.", releaseError)
        return false
      }
    })
  )

  return NextResponse.json({ due: results.length, sent: results.filter(Boolean).length })
}
