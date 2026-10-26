# Authorized account setup

Run `authorized-accounts.sql` in the **Fusion LCC** project's SQL editor before deploying the feature. It secures the existing `AuthorizedAccounts` table, restricts each authorized user to one primary account, prevents self-links, and removes links when either sign-in account is deleted. It does not copy athletes or create additional billing customers.

The application reads and writes links only through server actions with the service role. Browser clients have no direct access to the table. Primary parents create a new sign-in with an email and initial password, then share those credentials with the authorized person. Existing email addresses are rejected; existing accounts are never reassigned or overwritten.

Authorized users share the primary family's profile, athletes, enrollments, calendar, invoices, subscriptions, and saved payment methods. They sign contracts in their own name. The primary parent alone manages authorized accounts. Removing access deletes the family link and takes effect on subsequent requests, including requests from an existing session; it keeps the person's own sign-in account.

This repository's connected Supabase management tool could not access the Fusion LCC project when this feature was implemented. The setup script has **not** been applied to the live database. Table columns and server read access were verified through the project's Data API; automated tests cover the app's authorization and account lifecycle.
