-- Scheduled cancellations, and athletes who return to a class or team.
--
-- Safe to re-run. The app works before and after this runs. Until then, staff
-- do not see when a canceled subscription ends, and an enrollment cannot be
-- re-assigned to a class or team the athlete left before.

-- When a subscription ends instead of renewing. Null while it renews.
alter table public."Enrollments" add column if not exists subscription_ends_at timestamptz;
alter table public."CheerEnrollments" add column if not exists subscription_ends_at timestamptz;

-- One open enrollment per athlete and class or team. Closed ones stay on file
-- without blocking a new one. The new rule is added before the old one goes,
-- so there is never a moment without either.
create unique index if not exists enrollments_one_open_per_class_idx
  on public."Enrollments" (athlete_id, class_id)
  where status not in ('canceled', 'denied');
alter table public."Enrollments" drop constraint if exists "Enrollments_athlete_id_class_id_key";

create unique index if not exists cheer_enrollments_one_open_per_team_idx
  on public."CheerEnrollments" (athlete_id, team_id)
  where status not in ('canceled', 'denied');
-- Named for classes, but it covers athlete_id and team_id.
alter table public."CheerEnrollments" drop constraint if exists cheerenrollments_athlete_id_class_id_key;

notify pgrst, 'reload schema';
