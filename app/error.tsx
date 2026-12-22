"use client"

import Link from "next/link"
import { useEffect } from "react"

import { PageMessage, pageMessageActionClassNames } from "@/components/page_message"

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown
  retry: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <PageMessage
      eyebrow="Something went wrong"
      title="This page didn't load"
      description="It's usually temporary, so please try again. If it keeps happening, let us know and we'll help."
    >
      <button
        type="button"
        onClick={() => retry()}
        className={pageMessageActionClassNames.primary}
      >
        Try Again
      </button>
      <Link href="/" className={pageMessageActionClassNames.secondary}>
        Go Home
      </Link>
      <Link href="/contact" className={pageMessageActionClassNames.secondary}>
        Contact Us
      </Link>
    </PageMessage>
  )
}
