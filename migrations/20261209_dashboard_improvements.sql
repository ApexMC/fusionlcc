-- Dashboard improvements (parent and owner/admin dashboards).
--
-- Every statement is idempotent so this file can be re-run safely. The app
-- reads these tables with the service-role client and degrades gracefully
-- (hides the feature or falls back to the old behavior) until this runs.
-- Row level security is enabled with no policies, so only the service role
-- can read or write the new tables.

create extension if not exists pgcrypto;

-- Parent: report an upcoming absence from the calendar. Staff see the report
-- pre-filled as excused on the session roster and confirm it by saving.
create table if not exists public."AbsenceReports" (
  report_id uuid primary key default gen_random_uuid(),
  program text not null check (program in ('class', 'cheer')),
  session_id text not null,
  athlete_id text not null,
  enrollment_id text,
  family_user_id uuid not null,
  reported_by uuid not null,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (program, session_id, athlete_id)
);
create index if not exists absence_reports_family_idx on public."AbsenceReports" (family_user_id, created_at desc);
alter table public."AbsenceReports" enable row level security;

-- Parent: private calendar (ICS) subscription link per family.
alter table public."Parents" add column if not exists calendar_feed_token text;
create unique index if not exists parents_calendar_feed_token_idx
  on public."Parents" (calendar_feed_token) where calendar_feed_token is not null;

-- Parent: permission level for authorized family accounts.
-- view = read only; pay = view + pay and manage cards; full = everything the
-- primary parent can do except managing authorized accounts. Existing links
-- keep the full access they had before this column existed.
alter table public."AuthorizedAccounts" add column if not exists access_level text not null default 'full';
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'authorized_accounts_access_level_check'
  ) then
    alter table public."AuthorizedAccounts"
      add constraint authorized_accounts_access_level_check
      check (access_level in ('view', 'pay', 'full'));
  end if;
end $$;

-- Owner/admin: class capacity and waitlists. A waitlisted request stays
-- pending and is ordered by waitlisted_at.
alter table public."ClassSchedules" add column if not exists capacity integer;
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'class_schedules_capacity_check'
  ) then
    alter table public."ClassSchedules"
      add constraint class_schedules_capacity_check check (capacity is null or capacity > 0);
  end if;
end $$;
alter table public."Enrollments" add column if not exists waitlisted_at timestamptz;

-- Owner/admin: notes on the family detail page.
create table if not exists public."FamilyNotes" (
  note_id uuid primary key default gen_random_uuid(),
  parent_id text not null,
  body text not null check (char_length(body) between 1 and 4000),
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists family_notes_parent_idx on public."FamilyNotes" (parent_id, created_at desc);
alter table public."FamilyNotes" enable row level security;

-- Owner/admin: activity log written by admin server actions.
create table if not exists public."ActivityLog" (
  activity_id uuid primary key default gen_random_uuid(),
  actor_user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_log_created_idx on public."ActivityLog" (created_at desc);
create index if not exists activity_log_entity_idx on public."ActivityLog" (entity_type, entity_id, created_at desc);
alter table public."ActivityLog" enable row level security;

-- Owner/admin: assign coaches to class and cheer schedules. Once any
-- assignment exists, coaches only see and record attendance for sessions on
-- schedules assigned to them.
create table if not exists public."ScheduleCoaches" (
  program text not null check (program in ('class', 'cheer')),
  schedule_id text not null,
  coach_user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (program, schedule_id, coach_user_id)
);
create index if not exists schedule_coaches_coach_idx on public."ScheduleCoaches" (coach_user_id);
alter table public."ScheduleCoaches" enable row level security;
