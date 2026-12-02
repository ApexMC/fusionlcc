import { NextResponse } from "next/server"

import { sendContactEmail } from "@/lib/contact/email"

const limits = { name: 120, email: 254, subject: 150, message: 5000 } as const
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function readField(body: Record<string, unknown>, key: keyof typeof limits) {
  const value = body[key]
  return typeof value === "string" ? value.trim() : ""
}

// Keep header values on a single line.
function singleLine(value: string) {
  return value.replace(/[\r\n]+/g, " ")
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin")
  if (
    (origin && origin !== new URL(request.url).origin) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    return NextResponse.json({ error: "Messages must be sent from this site." }, { status: 403 })
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }

  // Hidden field that people never fill in. Pretend success so bots move on.
  if (typeof body.website === "string" && body.website.trim()) {
    return NextResponse.json({ ok: true })
  }

  const name = singleLine(readField(body, "name"))
  const email = readField(body, "email")
  const subject = singleLine(readField(body, "subject"))
  const message = readField(body, "message")

  if (!name || !email || !subject || !message) {
    return NextResponse.json({ error: "Please fill in every field." }, { status: 400 })
  }
  if (!emailPattern.test(email) || email.length > limits.email) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 })
  }
  if (name.length > limits.name || subject.length > limits.subject || message.length > limits.message) {
    return NextResponse.json({ error: "Your message is too long." }, { status: 400 })
  }

  try {
    await sendContactEmail({
      email,
      subject: `LCC Contact Form: ${subject}`,
      message: `Name: ${name}\nEmail: ${email}\n\nMessage: ${message}`,
    })
  } catch (error) {
    console.error("Contact form email failed", error)
    return NextResponse.json(
      { error: "Your message could not be sent. Please try again or call us." },
      { status: 502 }
    )
  }

  return NextResponse.json({ ok: true })
}
