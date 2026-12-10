import type { Metadata } from "next"

import { pageMetadata } from "@/lib/site"

export const metadata: Metadata = pageMetadata({
  title: "Sign In",
  description:
    "Sign in to your Limitless Cheer & Gymnastics family account to manage athletes, class enrollments, and payments.",
  path: "/login",
})

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children
}
