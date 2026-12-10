import "server-only"

/** The canonical site URL for emails and return links, without a trailing slash. */
export function getConfiguredSiteUrl() {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim()

  if (configuredUrl) {
    return configuredUrl.replace(/\/+$/, "")
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`
  }

  return null
}

export function getAccountUrl() {
  return `${getConfiguredSiteUrl() ?? "https://fusionlcc.com"}/account`
}

/** True when the browser reports that a request came from another site. */
export function isCrossSiteRequest(request: Request) {
  const origin = request.headers.get("origin")

  return (
    (origin !== null && origin !== new URL(request.url).origin) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
}

/**
 * The origin for Stripe return links. The browser's Origin header is used
 * only when it names this site, so a request cannot send families elsewhere.
 */
export function getRequestSiteOrigin(request: Request) {
  const requestOrigin = new URL(request.url).origin
  const originHeader = request.headers.get("origin")

  return originHeader === requestOrigin
    ? originHeader
    : getConfiguredSiteUrl() ?? requestOrigin
}
