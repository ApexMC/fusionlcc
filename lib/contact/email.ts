import "server-only"

import nodemailer from "nodemailer"

import { renderEmail, type EmailMessage } from "./template"

type ContactEmailInput = {
  email?: string | null
  message: EmailMessage
  to?: string | string[] | null
  bcc?: string | string[] | null
}

/** Parent records represent one mailbox. Do not expand them into recipient lists. */
export function getParentEmailAddress(value: string | null | undefined) {
  const email = value?.trim()
  return email && /^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+$/.test(email) ? email : null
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

// Keep each email to a modest number of blind copies so mail providers
// do not reject or flag the message.
const bccBatchSize = 50

/**
 * Blind-copies a list of families in batches. The gym inbox receives the
 * visible copy of each one. Stops at the first failure and reports how many
 * families were already emailed, so callers can say exactly what went out.
 */
export async function sendBulkFamilyEmail({
  recipients,
  message,
}: {
  recipients: string[]
  message: EmailMessage
}): Promise<{ sent: number; error: unknown }> {
  let sent = 0

  try {
    for (let index = 0; index < recipients.length; index += bccBatchSize) {
      const batch = recipients.slice(index, index + bccBatchSize)
      await sendContactEmail({
        email: process.env.CONTACT_FROM_EMAIL,
        message,
        bcc: batch,
      })
      sent += batch.length
    }
  } catch (error) {
    return { sent, error }
  }

  return { sent, error: null }
}

export async function sendContactEmail({
  email,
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
    ...renderEmail(message),
    replyTo: email?.trim() || process.env.CONTACT_FROM_EMAIL,
  })
}
