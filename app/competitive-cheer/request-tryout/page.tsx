import { TryoutRequestForm } from "@/components/cheer/tryout_request_form"
import { getAccountSession } from "@/lib/account/auth"
import { getCheerTryoutRequestData } from "@/lib/account/data"
import { redirectToLogin } from "@/lib/login-redirect"
import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Request a Tryout",
  robots: { index: false, follow: false },
}

export default async function RequestTryoutPage() {
  const session = await getAccountSession()

  if (!session?.userId) {
    return redirectToLogin()
  }

  const requestData = await getCheerTryoutRequestData(
    session.primaryUserId ?? session.userId
  )

  return (
    <div className="flex flex-1 flex-col items-center justify-start bg-zinc-100 font-sans dark:bg-zinc-900">
      <main className="flex min-h-[50vh] w-full max-w-3xl flex-1 flex-col items-center justify-center bg-zinc-100 px-6 py-16 dark:bg-zinc-900 sm:px-16">
        <h1 className="text-center text-4xl font-bold text-zinc-800 dark:text-zinc-200">
          Request a Competitive Cheer Tryout
        </h1>
        <p className="mt-4 max-w-2xl text-center leading-7 text-zinc-600 dark:text-zinc-300">
          Select an athlete from your account and the team they are interested
          in. Our staff will review your request and notify you soon.
          Cheer contract including all pricing information and terms and 
          conditions will be provided for your review and signature upon approval.
        </p>
        <TryoutRequestForm
          athletes={requestData.athletes}
          teams={requestData.teams}
        />
      </main>
    </div>
  )
}
