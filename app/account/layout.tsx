// app/dashboard/layout.tsx

import type { Metadata } from "next";
import { UnsavedChangesProvider } from "@/components/account/unsaved_changes";
import { SITE_NAME } from "@/lib/site";
import { redirectToLogin } from "@/lib/login-redirect";
import createClient from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: { default: "My Account", template: `%s | ${SITE_NAME}` },
  robots: { index: false, follow: false },
};

export default async function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const { data: claims, error } = await supabase.auth.getClaims();

  if (error || !claims?.claims?.sub) {
    return redirectToLogin();
  }
{/*
  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("user_id", claims.claims.sub)
    .in("role", ["owner", "admin", "parent", "coach"])
    .maybeSingle();

  if (!membership) {
    redirect("/unauthorized");
  }
*/}

  return <UnsavedChangesProvider>{children}</UnsavedChangesProvider>;
}