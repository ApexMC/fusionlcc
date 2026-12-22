import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

import { RETURN_PATH_HEADER } from "@/lib/return-path"

// Server Components cannot write cookies, so a session refreshed while
// rendering a page is never saved. The proxy runs before every page and
// route, refreshes an expired Supabase session, and writes the new auth
// cookies to both the request (for this render) and the response (for the
// browser). It only keeps the session fresh: page-level guards still decide
// who may see what.
export async function proxy(request: NextRequest) {
  // Server Components cannot see their own address, so pass it along for
  // redirectToLogin(). Always set it here, so a visitor cannot supply one.
  request.headers.set(
    RETURN_PATH_HEADER,
    `${request.nextUrl.pathname}${request.nextUrl.search}`
  )

  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet, headers) => {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
          // Responses that set auth cookies must never be cached and shared.
          Object.entries(headers ?? {}).forEach(([key, value]) =>
            response.headers.set(key, value)
          )
        },
      },
    }
  )

  // Do not put code between creating the client and this call: getClaims()
  // is what refreshes an expired session and triggers setAll above.
  await supabase.auth.getClaims()

  return response
}

export const config = {
  matcher: [
    // Skip static assets, images, and the Stripe webhook (no user session).
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|api/stripe/webhook|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
}
