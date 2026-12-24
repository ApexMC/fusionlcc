import type { EmailDetails, EmailMessage } from "./template"

type FamilyContact = {
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  city?: string | null
  state?: string | null
  zip_code?: string | null
}

function familyContactDetails(parent: FamilyContact | null | undefined): EmailDetails {
  const location = [parent?.city, [parent?.state, parent?.zip_code].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ")

  return {
    heading: "Family contact",
    rows: [
      ["Parent name", [parent?.first_name, parent?.last_name].filter(Boolean).join(" ") || "Not provided"],
      ["Address", [parent?.address, location].filter(Boolean).join(", ") || "Not provided"],
      ["Phone number", parent?.phone || "Not provided"],
      ["Email", parent?.email || "Not provided"],
    ],
  }
}

export function contactFormMessage(name: string, email: string, subject: string, message: string): EmailMessage {
  return {
    subject: `LCC Contact Form: ${subject}`,
    category: "Website inquiry",
    title: subject,
    blocks: [
      { rows: [["Name", name], ["Email", email]] },
      message,
      "Reply to this email to respond to the sender.",
    ],
  }
}

export function familyAnnouncementMessage(subject: string, message: string): EmailMessage {
  return {
    subject,
    category: "Family announcement",
    title: subject,
    blocks: [{ text: message, linkify: true }],
  }
}

export function scheduleSeasonMessage(season: string, accountUrl: string): EmailMessage {
  return {
    subject: `LCC Schedule Season Changed: ${season} now active`,
    category: "Class schedules",
    title: `${season} class schedule is now active`,
    blocks: [
      "Please sign in to your parent account and update each athlete's enrollment schedule for the new season.",
      { label: "Open account dashboard", url: accountUrl },
      "Please contact us if you have any questions.",
    ],
  }
}

export function classCancellationMessage({
  className,
  date,
  time,
  schedule,
  familyAthleteNames,
  makeup,
}: {
  className: string
  date: string
  time: string
  schedule: string
  familyAthleteNames: string[]
  makeup?: { date: string; time: string }
}): EmailMessage {
  const canceledSession: EmailDetails = {
    heading: "Canceled session",
    rows: [["Class", className], ["Date", date], ["Time", time], ["Schedule", schedule]],
  }
  if (familyAthleteNames.length) {
    canceledSession.rows.push([
      familyAthleteNames.length === 1 ? "Your athlete" : "Your athletes",
      familyAthleteNames.join(", "),
    ])
  }

  const makeupDetails: EmailDetails[] = makeup ? [{
    heading: "Makeup session",
    rows: [["Class", className], ["Date", makeup.date], ["Time", makeup.time]],
  }] : []

  return {
    subject: makeup
      ? `LCC Session Canceled / Makeup Scheduled: ${className}`
      : `LCC Session Canceled: ${className} on ${date}`,
    category: "Class schedules",
    title: makeup ? "Class canceled · Makeup scheduled" : "Class session canceled",
    blocks: [
      "The class session below has been canceled.",
      canceledSession,
      ...makeupDetails,
      "Please contact us if you have any questions.",
    ],
  }
}

type RequestedEnrollment = {
  athleteName: string
  className: string
  scheduleLabel: string | null
}

export function enrollmentRequestMessage(
  { athleteName, className, scheduleLabel }: RequestedEnrollment,
  parent: FamilyContact | null | undefined,
  waitlisted: boolean,
): EmailMessage {
  return {
    subject: `LCC New Athlete Registration${waitlisted ? " (waitlist)" : ""}: ${athleteName}`,
    category: "Class enrollment",
    title: waitlisted ? "New waitlist request" : "New athlete registration",
    blocks: [
      ...(waitlisted ? ["This class is full. The request was added to the waitlist."] : []),
      {
        heading: "Registration details",
        rows: [["Athlete", athleteName], ["Requested class", className], ["Selected time", scheduleLabel ?? "Not selected"]],
      },
      familyContactDetails(parent),
    ],
  }
}

export function enrollmentDecisionMessage({
  athleteName,
  className,
  scheduleLabel,
  parentName,
  approved,
  hasCheerEnrollment,
  accountUrl,
}: RequestedEnrollment & {
  parentName: string
  approved: boolean
  hasCheerEnrollment: boolean
  accountUrl: string
}): EmailMessage {
  const rows: [string, string][] = [["Athlete", athleteName], ["Class", className]]
  if (scheduleLabel) rows.push(["Schedule", scheduleLabel])

  const blocks: EmailMessage["blocks"] = [
    `Hello ${parentName},`,
    approved
      ? `Your enrollment request for ${athleteName} has been approved.`
      : `Your enrollment request for ${athleteName} was not approved at this time.`,
    { rows },
  ]

  if (!approved) {
    blocks.push("Please contact us if you have questions or would like help finding another class option.")
  } else if (hasCheerEnrollment) {
    blocks.push(`No payment is required for this class enrollment because ${athleteName} already has a cheer enrollment.`)
  } else {
    blocks.push(
      "Please sign in and visit your account dashboard to complete payment setup for this enrollment.",
      { label: "Open account dashboard", url: accountUrl },
    )
  }

  return {
    subject: `LCC Enrollment ${approved ? "Approved" : "Denied"}: ${athleteName}`,
    category: "Class enrollment",
    title: approved ? "Class enrollment approved" : "Class enrollment update",
    blocks,
  }
}

export function cheerTryoutMessage(athleteName: string, teamName: string, parent: FamilyContact | null | undefined): EmailMessage {
  return {
    subject: `LCC Competitive Cheer Tryout Request: ${athleteName}`,
    category: "Competitive cheer",
    title: "New cheer tryout request",
    blocks: [
      { heading: "Tryout details", rows: [["Athlete", athleteName], ["Requested team", teamName]] },
      familyContactDetails(parent),
    ],
  }
}

export function cheerApprovalMessage({
  athleteName,
  parentName,
  teamName,
  accountUrl,
}: {
  athleteName: string
  parentName: string
  teamName: string
  accountUrl: string
}): EmailMessage {
  return {
    subject: `Congratulations! ${athleteName} Made ${teamName}`,
    category: "Competitive cheer",
    title: `Welcome to ${teamName}!`,
    blocks: [
      `Hello ${parentName},`,
      `Congratulations! ${athleteName} made ${teamName}!`,
      "Please sign in to your account dashboard to review and sign the cheer contract. After signing, follow the payment instructions on your dashboard.",
      { label: "Open dashboard to sign", url: accountUrl },
      "We are excited to welcome you to the team!",
    ],
  }
}

export function staffInviteMessage(firstName: string, link: string, reminder: boolean): EmailMessage {
  return {
    subject: reminder ? "Your Fusion LCC staff invite" : "You're invited to the Fusion LCC staff portal",
    category: "Staff portal",
    title: reminder ? "Your new staff setup link" : "You’re invited to the staff portal",
    blocks: [
      `Hi ${firstName || "there"},`,
      reminder
        ? "Here is a new link to set up your Fusion LCC staff account."
        : "You have been added as a coach on the Fusion LCC staff portal.",
      "Use this link to choose a password and sign in. It works once and expires soon.",
      { label: "Set your password", url: link, showUrl: true },
      "If you were not expecting this email, you can ignore it.",
    ],
  }
}

export function clockOutReminderMessage(clockedInAt: string, timeClockUrl: string): EmailMessage {
  return {
    subject: "Reminder: you're still clocked in",
    category: "Time clock",
    title: "Are you still working?",
    blocks: [
      `You clocked in at ${clockedInAt} today and haven't clocked out yet.`,
      "If you're done for the day, please clock out now. If you're still working, you can ignore this email.",
      { label: "Open time clock", url: timeClockUrl, showUrl: true },
      "Shifts left open are closed overnight with an estimated time, and you'll be asked to confirm it.",
    ],
  }
}

export function paymentReminderMessage({
  firstName,
  invoices,
  total,
  accountUrl,
}: {
  firstName: string | null
  invoices: { description: string; amount: string; due: string | null; url: string }[]
  total: string
  accountUrl: string
}): EmailMessage {
  return {
    subject: "Payment reminder from Fusion LCC",
    category: "Billing",
    title: "Payment reminder",
    blocks: [
      firstName ? `Hi ${firstName},` : "Hello,",
      invoices.length === 1
        ? "We weren't able to collect a recent payment. You can pay the open invoice below."
        : `We weren't able to collect ${invoices.length} recent payments. You can pay the open invoices below.`,
      { rows: [["Total due", total]] },
      ...invoices.map((invoice) => {
        const rows: [string, string][] = [["Amount due", invoice.amount]]
        if (invoice.due) rows.push(["Due date", invoice.due])
        return {
          heading: invoice.description,
          rows,
          action: { label: "Pay invoice securely", url: invoice.url },
        }
      }),
      "To update the card we charge each month, sign in and open Subscriptions & Payments.",
      { label: "Open account dashboard", url: accountUrl },
      "If you've already paid, thank you, and please ignore this email. Reply with any questions.",
    ],
  }
}
