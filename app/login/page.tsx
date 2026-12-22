import { LoginForm } from "@/components/login/login_form"
import { getSafeReturnPath } from "@/lib/return-path"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { next, error } = await searchParams

  return (
    <LoginForm
      returnPath={getSafeReturnPath(next)}
      linkFailed={error === "invalid_link"}
    />
  )
}
