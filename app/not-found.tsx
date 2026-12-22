import type { Metadata } from "next"
import Link from "next/link"

import { PageMessage, pageMessageActionClassNames } from "@/components/page_message"

export const metadata: Metadata = {
  title: "Page Not Found",
  robots: { index: false },
}

export default function NotFound() {
  return (
    <PageMessage
      eyebrow="Page not found"
      title="We couldn't find that page"
      description="The link may be out of date, or the class or page may have moved. Here are some places to go next."
    >
      <Link href="/classes" className={pageMessageActionClassNames.primary}>
        View Classes
      </Link>
      <Link href="/account" className={pageMessageActionClassNames.secondary}>
        My Account
      </Link>
      <Link href="/contact" className={pageMessageActionClassNames.secondary}>
        Contact Us
      </Link>
    </PageMessage>
  )
}
