import "server-only"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { getLoginPath, RETURN_PATH_HEADER } from "@/lib/return-path"

/** Sends a signed-out visitor to sign in, then back to the page they wanted. */
export async function redirectToLogin(): Promise<never> {
  redirect(getLoginPath((await headers()).get(RETURN_PATH_HEADER)))
}
