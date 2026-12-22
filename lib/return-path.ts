// Where to send someone after they sign in or confirm their email.
// Shared by the browser and the server, so keep it free of either's APIs
// except inside rememberReturnPath.

export const RETURN_PATH_HEADER = "x-return-path"
export const RETURN_PATH_COOKIE = "return_to"

const PLACEHOLDER_ORIGIN = "https://return-path.invalid"
const RETURN_PATH_COOKIE_MAX_AGE = 60 * 60 * 24

/**
 * Accepts only a path on this site. Anything that could leave the site, or
 * loop back to signing in, is dropped.
 */
export function getSafeReturnPath(value: string | string[] | null | undefined) {
  if (typeof value !== "string" || !value.startsWith("/")) return null

  let url: URL
  try {
    url = new URL(value, PLACEHOLDER_ORIGIN)
  } catch {
    return null
  }

  // "//host" and "/\host" change the origin. "/.//host" does not, but it
  // resolves to a path that would when used as a redirect.
  if (url.origin !== PLACEHOLDER_ORIGIN || url.pathname.startsWith("//")) return null
  if (/^\/(login|auth|api)(\/|$)/.test(url.pathname)) return null

  return `${url.pathname}${url.search}${url.hash}`
}

export function getLoginPath(returnPath?: string | null) {
  const safePath = getSafeReturnPath(returnPath)

  return safePath ? `/login?next=${encodeURIComponent(safePath)}` : "/login"
}

/**
 * Keeps the return path while a new parent leaves to confirm their email. A
 * cookie is used rather than the link itself, because Supabase only accepts
 * redirect addresses it has been told about. Only the callback can read it.
 */
export function rememberReturnPath(returnPath: string | null) {
  const secure = window.location.protocol === "https:" ? "; secure" : ""

  document.cookie =
    `${RETURN_PATH_COOKIE}=${encodeURIComponent(returnPath ?? "")}` +
    `; path=/auth/callback; samesite=lax${secure}` +
    `; max-age=${returnPath ? RETURN_PATH_COOKIE_MAX_AGE : 0}`
}
