import "server-only"

import nodemailer from "nodemailer"

type ContactEmailInput = {
  email?: string | null
  subject: string
  message: string
  to?: string | string[] | null
  bcc?: string | string[] | null
}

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

/** Contact lines for staff notifications, built from the family's saved profile. */
export function formatFamilyContactLines(parent: FamilyContact | null | undefined) {
  const location = [parent?.city, [parent?.state, parent?.zip_code].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ")

  return [
    `Parent Name: ${[parent?.first_name, parent?.last_name].filter(Boolean).join(" ") || "Not provided"}`,
    `Address: ${[parent?.address, location].filter(Boolean).join(", ") || "Not provided"}`,
    `Phone Number: ${parent?.phone || "Not provided"}`,
    `Email: ${parent?.email || "Not provided"}`,
  ]
}

// Empty lists become undefined so the default inbox fallback and the
// "no recipients" check below still apply.
function compactRecipients(value: string | string[] | null | undefined) {
  if (!Array.isArray(value)) {
    return value?.trim() || undefined
  }

  const recipients = value.map((item) => item.trim()).filter(Boolean)
  return recipients.length ? recipients : undefined
}

export async function sendContactEmail({
  email,
  subject,
  message,
  to,
  bcc,
}: ContactEmailInput) {
  const primaryRecipient =
    compactRecipients(to) ||
    process.env.CONTACT_TO_EMAIL?.trim() ||
    process.env.CONTACT_FROM_EMAIL?.trim()
  const blindCopyRecipients = compactRecipients(bcc)

  if (!primaryRecipient && !blindCopyRecipients) {
    throw new Error("No email recipients are configured.")
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  })

  await transporter.sendMail({
    from: process.env.CONTACT_FROM_EMAIL,
    to: primaryRecipient,
    bcc: blindCopyRecipients,
    subject,
    text: message,
    replyTo: email?.trim() || process.env.CONTACT_FROM_EMAIL,
  })
}
