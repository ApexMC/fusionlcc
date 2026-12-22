"use client"

import Image from "next/image"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { Eye, EyeOff, TriangleAlert } from "lucide-react"
import { Tabs } from "radix-ui"

import limitlessLogo from "@/public/images/logos/limitless_logo.png"
import { rememberReturnPath } from "@/lib/return-path"
import createClient from "@/lib/supabase/client"
import { cn } from "@/lib/utils"

const REGISTRATION_COOLDOWN_MS = 3 * 60 * 1000
const REGISTRATION_COOLDOWN_KEY = "fusionlcc:registration-cooldown-until"

const labelClassName = "text-sm font-medium text-zinc-800 dark:text-zinc-200"
// 16px text on phones, or iOS zooms the page when a field is focused.
const inputClassName =
  "mt-2 min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 outline-none focus:ring-2 focus:ring-purple-600 sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
const submitClassName =
  "min-h-11 w-full rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-purple-700 focus:outline-none focus:ring-2 focus:ring-purple-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
const tabClassName =
  "min-h-11 flex-1 border-b-2 border-transparent py-3 text-sm font-medium text-zinc-600 transition-colors outline-none hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-purple-600 data-[state=active]:border-purple-600 data-[state=active]:text-purple-600 dark:text-zinc-400 dark:hover:text-zinc-50 dark:data-[state=active]:text-purple-400"

type LoginTab = "signin" | "signup"
type Notice = { tone: "success" | "error"; text: string }

function formatCooldown(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `Retry in ${minutes}m ${seconds % 60}s`
}

function formatPhoneInput(value: string): string {
  const digits = value.replace(/\D/g, "")
  const national = digits.startsWith("1") ? digits.slice(1, 11) : digits.slice(0, 10)

  if (!national) return ""
  if (national.length < 4) return `+1 (${national}`
  if (national.length < 7) return `+1 (${national.slice(0, 3)}) ${national.slice(3)}`
  return `+1 (${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`
}

function getConfirmationUrl() {
  const callbackUrl = new URL("/auth/callback", window.location.origin)
  callbackUrl.searchParams.set("next", "/login")
  return callbackUrl.toString()
}

function isUnconfirmedEmailError(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "email_not_confirmed"
  )
}

function NoticeMessage({ notice }: { notice: Notice | null }) {
  if (!notice) return null

  return (
    <div
      role={notice.tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-lg p-3 text-sm",
        notice.tone === "error"
          ? "bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400"
          : "bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400"
      )}
    >
      {notice.text}
    </div>
  )
}

function PasswordField({
  id,
  autoComplete,
  value,
  onChange,
}: {
  id: string
  autoComplete: "current-password" | "new-password"
  value: string
  onChange: (value: string) => void
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div>
      <label htmlFor={id} className={labelClassName}>
        Password
      </label>
      <div className="relative">
        <input
          id={id}
          name="password"
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={cn(inputClassName, "pr-12")}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label="Show password"
          aria-pressed={visible}
          className="absolute right-0 bottom-0 flex size-11 items-center justify-center rounded-lg text-zinc-500 outline-none hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-purple-600 dark:text-zinc-400 dark:hover:text-zinc-50"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </div>
  )
}

export function LoginForm({
  returnPath,
  linkFailed,
}: {
  returnPath: string | null
  linkFailed: boolean
}) {
  const [activeTab, setActiveTab] = useState<LoginTab>("signin")
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [notice, setNotice] = useState<Notice | null>(null)
  const [needsConfirmation, setNeedsConfirmation] = useState(linkFailed)
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)
  const [cooldownSeconds, setCooldownSeconds] = useState<number | null>(null)
  const cooldownEndsAt = useRef(0)
  const signInEmailRef = useRef<HTMLInputElement>(null)
  const supabase = createClient()

  useEffect(() => {
    try {
      const storedCooldown = Number(
        window.localStorage.getItem(REGISTRATION_COOLDOWN_KEY)
      )
      if (Number.isFinite(storedCooldown)) {
        cooldownEndsAt.current = storedCooldown
      }
    } catch {
      // Continue with an in-memory cooldown if storage is unavailable.
    }

    const updateCooldown = () => {
      const remaining = Math.max(
        0,
        Math.ceil((cooldownEndsAt.current - Date.now()) / 1000)
      )
      setCooldownSeconds(remaining)

      if (remaining === 0 && cooldownEndsAt.current !== 0) {
        cooldownEndsAt.current = 0
        try {
          window.localStorage.removeItem(REGISTRATION_COOLDOWN_KEY)
        } catch {
          // Storage is optional; the in-memory cooldown still works.
        }
      }
    }

    const initialUpdate = window.setTimeout(updateCooldown, 0)
    const countdown = window.setInterval(updateCooldown, 1000)

    return () => {
      window.clearTimeout(initialUpdate)
      window.clearInterval(countdown)
    }
  }, [])

  function changeTab(tab: string) {
    setActiveTab(tab as LoginTab)
    setNotice(null)
    setPassword("")
  }

  async function handleSignIn(event: React.FormEvent) {
    event.preventDefault()
    setNotice(null)
    setLoading(true)

    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
    } catch (error: unknown) {
      if (isUnconfirmedEmailError(error)) setNeedsConfirmation(true)
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Failed to sign in",
      })
      setLoading(false)
      return
    }

    // A full page load, because the browser may still hold the signed-out
    // version of the page the visitor is returning to.
    window.location.assign(returnPath ?? "/account")
  }

  async function handleSignUp(event: React.FormEvent) {
    event.preventDefault()
    if (cooldownSeconds === null || cooldownSeconds > 0) return

    setNotice(null)
    setLoading(true)

    try {
      rememberReturnPath(returnPath)

      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: getConfirmationUrl(),
          data: {
            full_name: `${firstName.trim()} ${lastName.trim()}`,
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            phone: phone.replace(/[^0-9+]/g, ""),
          },
        },
      })

      if (error) throw error

      const cooldownUntil = Date.now() + REGISTRATION_COOLDOWN_MS
      cooldownEndsAt.current = cooldownUntil
      setCooldownSeconds(Math.ceil(REGISTRATION_COOLDOWN_MS / 1000))
      try {
        window.localStorage.setItem(REGISTRATION_COOLDOWN_KEY, String(cooldownUntil))
      } catch {
        // Storage is optional; the in-memory cooldown still works.
      }

      setNotice({
        tone: "success",
        text: returnPath
          ? "Check your email to confirm your account! The link brings you back to where you left off. Be sure to check your spam folder."
          : "Check your email to confirm your account! Be sure to check your spam folder.",
      })
    } catch (error: unknown) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Failed to sign up",
      })
    } finally {
      setLoading(false)
    }
  }

  async function resendConfirmation() {
    if (!signInEmailRef.current?.reportValidity()) return

    setNotice(null)
    setResending(true)

    try {
      rememberReturnPath(returnPath)

      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: getConfirmationUrl() },
      })
      if (error) throw error

      setNotice({
        tone: "success",
        text: "If that email still needs confirming, a new link is on its way. Be sure to check your spam folder.",
      })
    } catch (error: unknown) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "A new link could not be sent",
      })
    } finally {
      setResending(false)
    }
  }

  return (
    <section className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-16">
      <div className="festive-card space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <Image
          src={limitlessLogo}
          alt="Limitless Logo"
          loading="eager"
          width={125}
          className="mx-auto h-auto"
        />

        <Tabs.Root value={activeTab} onValueChange={changeTab} className="space-y-5">
          <Tabs.List
            aria-label="Sign in or sign up"
            className="flex border-b border-zinc-200 dark:border-zinc-800"
          >
            <Tabs.Trigger value="signin" className={tabClassName}>
              Sign In
            </Tabs.Trigger>
            <Tabs.Trigger value="signup" className={tabClassName}>
              Sign Up
            </Tabs.Trigger>
          </Tabs.List>

          <Tabs.Content value="signin" className="outline-none">
            <form onSubmit={handleSignIn} className="space-y-5">
              <div className="space-y-3 text-center">
                <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  Sign In
                </h1>
                <p className="text-zinc-600 dark:text-zinc-400">
                  {returnPath
                    ? "Sign in or create an account to continue. We'll take you right back to where you were."
                    : "Welcome to Limitless Cheer!"}
                </p>
              </div>

              {linkFailed && !notice ? (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200"
                >
                  <p className="font-medium">That email link didn&apos;t work.</p>
                  <p className="mt-1">
                    It may have expired, been used already, or been opened on a
                    different device. Your email may still be confirmed, so try
                    signing in first. If that doesn&apos;t work, enter your
                    email and ask for a new link below.
                  </p>
                </div>
              ) : null}

              <NoticeMessage notice={notice} />

              <div>
                <label htmlFor="signin-email" className={labelClassName}>
                  Email
                </label>
                <input
                  ref={signInEmailRef}
                  id="signin-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={inputClassName}
                />
              </div>
              <PasswordField
                id="signin-password"
                autoComplete="current-password"
                value={password}
                onChange={setPassword}
              />

              <button type="submit" disabled={loading} className={submitClassName}>
                {loading ? "Signing In..." : "Sign In"}
              </button>

              <div className="flex flex-wrap items-center justify-center gap-x-6 text-sm">
                <Link
                  href="/forgot-password"
                  className="inline-flex min-h-11 items-center text-purple-600 hover:underline dark:text-purple-400"
                >
                  Forgot Password?
                </Link>
                {needsConfirmation ? (
                  <button
                    type="button"
                    disabled={resending}
                    onClick={resendConfirmation}
                    className="inline-flex min-h-11 items-center text-purple-600 hover:underline disabled:opacity-50 dark:text-purple-400"
                  >
                    {resending ? "Sending..." : "Send a new confirmation link"}
                  </button>
                ) : null}
              </div>
            </form>
          </Tabs.Content>

          <Tabs.Content value="signup" className="outline-none">
            <form onSubmit={handleSignUp} className="space-y-5">
              <div className="space-y-3 text-center">
                <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  Sign Up
                </h1>
                <p className="text-zinc-600 dark:text-zinc-400">
                  {returnPath
                    ? "Create an account to continue. We'll take you right back to where you were."
                    : "Join Limitless Cheer Co. today!"}
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="signup-first-name" className={labelClassName}>
                    First Name
                  </label>
                  <input
                    id="signup-first-name"
                    name="firstName"
                    type="text"
                    autoComplete="given-name"
                    required
                    value={firstName}
                    onChange={(event) => setFirstName(event.target.value)}
                    className={inputClassName}
                  />
                </div>
                <div>
                  <label htmlFor="signup-last-name" className={labelClassName}>
                    Last Name
                  </label>
                  <input
                    id="signup-last-name"
                    name="lastName"
                    type="text"
                    autoComplete="family-name"
                    required
                    value={lastName}
                    onChange={(event) => setLastName(event.target.value)}
                    className={inputClassName}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="signup-phone" className={labelClassName}>
                  Phone
                </label>
                <input
                  id="signup-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  onChange={(event) => setPhone(formatPhoneInput(event.target.value))}
                  placeholder="+1 (555) 123-4567"
                  className={inputClassName}
                />
              </div>
              <div>
                <label htmlFor="signup-email" className={labelClassName}>
                  Email
                </label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={inputClassName}
                />
              </div>
              <PasswordField
                id="signup-password"
                autoComplete="new-password"
                value={password}
                onChange={setPassword}
              />

              <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  We&apos;ll email you a link to confirm your account. Open it on
                  this same device.
                </span>
              </p>

              <button
                type="submit"
                disabled={loading || cooldownSeconds === null || cooldownSeconds > 0}
                className={submitClassName}
              >
                {loading
                  ? "Signing Up..."
                  : cooldownSeconds && cooldownSeconds > 0
                    ? formatCooldown(cooldownSeconds)
                    : "Sign Up"}
              </button>

              <NoticeMessage notice={notice} />
            </form>
          </Tabs.Content>
        </Tabs.Root>
      </div>
    </section>
  )
}
