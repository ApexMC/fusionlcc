-- Stop the public API from creating or changing enrollments.
--
-- A policy let any signed-in user insert any enrollment row, including an
-- active one that skips approval and payment. The app only writes enrollments
-- with the service-role client, so it is not affected. Read policies are left
-- alone.
--
-- Safe to re-run.
drop policy if exists "Enable insert for authenticated users only" on public."Enrollments";

revoke insert, update, delete, truncate on table public."Enrollments" from public, anon, authenticated;
revoke insert, update, delete, truncate on table public."CheerEnrollments" from public, anon, authenticated;

-- Fail loudly if any access is left, for example through a column grant.
do $$
declare
  v_table text;
  v_role text;
begin
  foreach v_table in array array['public."Enrollments"', 'public."CheerEnrollments"'] loop
    foreach v_role in array array['anon', 'authenticated'] loop
      if has_any_column_privilege(v_role, v_table, 'insert, update')
        or has_table_privilege(v_role, v_table, 'delete, truncate')
      then
        raise exception '% can still change %.', v_role, v_table;
      end if;
    end loop;
    if not has_table_privilege('service_role', v_table, 'insert')
      or not has_table_privilege('service_role', v_table, 'update')
      or not has_table_privilege('service_role', v_table, 'delete')
    then
      raise exception 'The app''s service role lost access to %.', v_table;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
