import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";

import createClient from "@/lib/supabase/server";

const supportedEmailOtpTypes = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
] as const satisfies readonly EmailOtpType[];

type SupportedEmailOtpType = (typeof supportedEmailOtpTypes)[number];

function isSupportedEmailOtpType(
  value: string | null
): value is SupportedEmailOtpType {
  return supportedEmailOtpTypes.some((type) => type === value);
}

function getSafeRedirectPath(value: string | null, requestUrl: string) {
  if (!value || !value.startsWith("/")) {
    return "/login";
  }

  // Resolve the path the same way the redirect will, so tricks such as
  // "//host" or "/\host" cannot send the user to another origin.
  const origin = new URL(requestUrl).origin;
  const resolved = new URL(value, origin);

  if (resolved.origin !== origin) {
    return "/login";
  }

  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const next = getSafeRedirectPath(
    request.nextUrl.searchParams.get("next"),
    request.url
  );
  const supabase = await createClient();

  let error = null;
  let destination = next;

  if (code) {
    const result = await supabase.auth.exchangeCodeForSession(code);
    error = result.error;
  } else if (tokenHash && isSupportedEmailOtpType(type)) {
    ({ error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    }));

    if (!error) {
      // Invited staff choose their password the same way a reset does.
      destination =
        type === "recovery" || type === "invite"
          ? "/reset-password"
          : next === "/reset-password"
            ? "/login"
            : next;
    }
  } else {
    error = new Error("The authentication link is invalid.");
  }

  if (error) {
    const errorPath = next === "/reset-password" ? next : "/login";
    const errorUrl = new URL(errorPath, request.url);
    errorUrl.searchParams.set("error", "invalid_link");
    return NextResponse.redirect(errorUrl);
  }

  return NextResponse.redirect(new URL(destination, request.url));
}
