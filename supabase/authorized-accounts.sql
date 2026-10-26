-- Run once in the Fusion LCC project's SQL editor before deploying this feature.
-- Family delegation is managed by authenticated server actions using service_role.
-- Browsers must never be able to forge or change these authorization records.
begin;

alter table public."AuthorizedAccounts" enable row level security;
revoke all on table public."AuthorizedAccounts" from public, anon, authenticated;
grant select, insert, delete on table public."AuthorizedAccounts" to service_role;

alter table public."AuthorizedAccounts"
  alter column primary_user_id set not null,
  alter column authorized_user_id set not null;

create unique index if not exists authorized_accounts_authorized_user_unique
  on public."AuthorizedAccounts" (authorized_user_id);
create index if not exists authorized_accounts_primary_user_index
  on public."AuthorizedAccounts" (primary_user_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public."AuthorizedAccounts"'::regclass and conname = 'authorized_accounts_different_users') then
    alter table public."AuthorizedAccounts" add constraint authorized_accounts_different_users
      check (primary_user_id <> authorized_user_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public."AuthorizedAccounts"'::regclass and conname = 'authorized_accounts_primary_user_fk') then
    alter table public."AuthorizedAccounts" add constraint authorized_accounts_primary_user_fk
      foreign key (primary_user_id) references auth.users(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public."AuthorizedAccounts"'::regclass and conname = 'authorized_accounts_authorized_user_fk') then
    alter table public."AuthorizedAccounts" add constraint authorized_accounts_authorized_user_fk
      foreign key (authorized_user_id) references auth.users(id) on delete cascade;
  end if;
end $$;

commit;
