-- Stop the public API from reading or changing who is an owner, admin, or coach.
--
-- organization_members decides every role in the app, but anyone with the
-- public key that ships to browsers could list it. The app only reads and
-- writes this table with the service-role client, and the signup trigger runs
-- inside the database, so neither is affected. Row policies are left alone:
-- without these privileges they no longer grant anything to API callers.
--
-- Safe to re-run.
revoke all on table public.organization_members from public, anon, authenticated;

-- Fail loudly if any access is left, for example through a column grant.
do $$
begin
  if has_any_column_privilege('anon', 'public.organization_members', 'select, insert, update, references')
    or has_any_column_privilege('authenticated', 'public.organization_members', 'select, insert, update, references')
    or has_table_privilege('anon', 'public.organization_members', 'delete, truncate')
    or has_table_privilege('authenticated', 'public.organization_members', 'delete, truncate')
  then
    raise exception 'organization_members is still reachable through the public API.';
  end if;
  if not has_table_privilege('service_role', 'public.organization_members', 'select')
    or not has_table_privilege('service_role', 'public.organization_members', 'update')
    or not has_table_privilege('service_role', 'public.organization_members', 'delete')
  then
    raise exception 'The app''s service role lost access to organization_members.';
  end if;
end $$;

notify pgrst, 'reload schema';
