import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";

import createClient from "@/lib/supabase/server";
import { getSafeReturnPath, RETURN_PATH_COOKIE } from "@/lib/return-path";

const RESET_PASSWORD_PATH = "/reset-password";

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

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  // "/login" and unsafe paths come back as null.
  const next = getSafeReturnPath(request.nextUrl.searchParams.get("next"));
  const isPasswordReset = next === RESET_PASSWORD_PATH;
  const rememberedPath = getSafeReturnPath(
    request.cookies.get(RETURN_PATH_COOKIE)?.value
  );
  // A working link also signs the person in, so skip the login page: go back
  // to what they were doing before they signed up, or to their account.
  const signedInPath =
    next && !isPasswordReset ? next : (rememberedPath ?? "/account");
  const supabase = await createClient();

  let error = null;
  let destination = isPasswordReset ? RESET_PASSWORD_PATH : signedInPath;

  if (code) {
    const result = await supabase.auth.exchangeCodeForSession(code);
    error = result.error;
  } else if (tokenHash && isSupportedEmailOtpType(type)) {
    ({ error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    }));

    // Invited staff choose their password the same way a reset does.
    destination =
      type === "recovery" || type === "invite"
        ? RESET_PASSWORD_PATH
        : signedInPath;
  } else {
    error = new Error("The authentication link is invalid.");
  }

  if (error) {
    const errorUrl = new URL(
      isPasswordReset ? RESET_PASSWORD_PATH : "/login",
      request.url
    );
    errorUrl.searchParams.set("error", "invalid_link");
    if (!isPasswordReset && rememberedPath) {
      errorUrl.searchParams.set("next", rememberedPath);
    }
    return NextResponse.redirect(errorUrl);
  }

  const response = NextResponse.redirect(new URL(destination, request.url));
  if (rememberedPath && destination === rememberedPath) {
    response.cookies.set(RETURN_PATH_COOKIE, "", {
      path: "/auth/callback",
      maxAge: 0,
    });
  }
  return response;
}
