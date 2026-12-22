import type { AccountSession } from "@/lib/account/auth"
import { familyAccessLevelDetails } from "@/lib/account/family-access"

/** Reminds authorized accounts whose family they are viewing, and what they can do. */
export function FamilyAccessNote({ session }: { session: AccountSession }) {
  if (!session.primaryUserId || session.primaryUserId === session.userId) return null

  return (
    <p className="rounded-lg border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
      You are signed in with{" "}
      <span className="font-medium text-foreground">
        {session.familyAccess === "owner" ? "full access" : familyAccessLevelDetails[session.familyAccess].label.toLowerCase()}
      </span>{" "}
      to this family account.
    </p>
  )
}
