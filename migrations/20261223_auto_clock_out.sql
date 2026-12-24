-- Close forgotten staff punches overnight and remind staff to clock out.
--
-- Two scheduled jobs:
--   auto-clock-out-staff       hourly; closes punches from before today and
--                              marks the time as an estimate to confirm.
--   remind-staff-to-clock-out  every 10 minutes; asks the website to email
--                              staff still on the clock after the last session.
--
-- Apply this BEFORE deploying the matching app code: the time clock pages read
-- the new columns. Safe to re-run.

-- auto_clocked_out_at: set when the clock-out time is an estimate. Cleared when
-- a coach or admin confirms or edits the punch, which is what allows approval.
alter table public."CoachTimeClockEntries"
  add column if not exists auto_clocked_out_at timestamptz,
  add column if not exists clock_out_reminder_sent_at timestamptz;

-- The app checks for an open punch before clocking in, but two quick taps could
-- both pass that check.
create unique index if not exists coach_time_clock_one_open_idx
  on public."CoachTimeClockEntries" (coach_user_id)
  where clock_out_at is null;

-- When a shift most likely ended: the end of that day's last class or practice.
-- Falls back to three hours on days without sessions, and when the last session
-- ended before the shift began or implies a shift of more than eight hours.
create or replace function public.expected_clock_out_at(p_clock_in_at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  with shift as (
    select (p_clock_in_at at time zone 'America/Indiana/Tell_City')::date as work_day
  ),
  last_session as (
    select max(session.ends_at) as ends_at
    from (
      select "date", ends_at, status from public."ClassSessions"
      union all
      select "date", ends_at, status from public."CheerSessions"
    ) session
    where session."date" = (select work_day from shift)
      and lower(coalesce(session.status, '')) not in ('canceled', 'cancelled')
  ),
  estimate as (
    select (shift.work_day + last_session.ends_at) at time zone 'America/Indiana/Tell_City' as ends_at
    from shift cross join last_session
  )
  select case
    when ends_at > p_clock_in_at and ends_at <= p_clock_in_at + interval '8 hours' then ends_at
    else p_clock_in_at + interval '3 hours'
  end
  from estimate;
$$;

-- Midnight at the gym, as an instant. The database itself runs in UTC.
create or replace function public.gym_day_start()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('day', now() at time zone 'America/Indiana/Tell_City')
    at time zone 'America/Indiana/Tell_City';
$$;

create or replace function public.auto_clock_out_staff()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today_start timestamptz := public.gym_day_start();
  v_closed integer;
begin
  with closed as (
    update public."CoachTimeClockEntries" entry
    set
      clock_out_at = least(public.expected_clock_out_at(entry.clock_in_at), v_today_start),
      auto_clocked_out_at = now(),
      updated_at = now()
    where entry.clock_out_at is null
      and entry.clock_in_at < v_today_start
      and coalesce(entry.status, 'pending') = 'pending'
    returning entry.time_clock_id, entry.clock_in_at, entry.clock_out_at
  ),
  logged as (
    insert into public."ActivityLog" (action, entity_type, entity_id, summary, details)
    select
      'time_clock.auto_closed',
      'time_clock',
      closed.time_clock_id::text,
      'Closed time entry #' || closed.time_clock_id || ' left open since '
        || to_char(closed.clock_in_at at time zone 'America/Indiana/Tell_City', 'FMMon FMDD, FMHH12:MI AM')
        || '. The clock-out time needs to be confirmed.',
      jsonb_build_object(
        'clock_in_at', closed.clock_in_at,
        'estimated_clock_out_at', closed.clock_out_at
      )
    from closed
  )
  select count(*) into v_closed from closed;

  return v_closed;
end;
$$;

-- Due 30 minutes after the shift most likely ended, on the same gym day.
create or replace function public.clock_out_reminder_due(p_clock_in_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_clock_in_at >= public.gym_day_start()
    and now() >= public.expected_clock_out_at(p_clock_in_at) + interval '30 minutes';
$$;

-- Shared by the database and the reminder route so only this job can trigger
-- it. Generated here and kept in Vault, so there is nothing to copy or set.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'clock_out_reminder_token') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'clock_out_reminder_token',
      'Authorizes the scheduled clock-out reminder request to the website.'
    );
  end if;
end $$;

-- Hands the due reminders to the website, marking each one so it is sent once.
-- The website clears the mark if the email fails, and the next run retries it.
create or replace function public.claim_clock_out_reminders(p_token text)
returns table (time_clock_id uuid, coach_user_id uuid, clock_in_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_token is null or p_token is distinct from (
    select decrypted_secret
    from vault.decrypted_secrets
    where name = 'clock_out_reminder_token'
  ) then
    raise exception 'Invalid reminder token.' using errcode = '28000';
  end if;

  return query
    update public."CoachTimeClockEntries" entry
    set clock_out_reminder_sent_at = now()
    where entry.clock_out_at is null
      and entry.clock_out_reminder_sent_at is null
      and public.clock_out_reminder_due(entry.clock_in_at)
    returning entry.time_clock_id, entry.coach_user_id, entry.clock_in_at;
end;
$$;

-- Calls the website only when someone is due a reminder.
create or replace function public.request_clock_out_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public."CoachTimeClockEntries" entry
    where entry.clock_out_at is null
      and entry.clock_out_reminder_sent_at is null
      and public.clock_out_reminder_due(entry.clock_in_at)
  ) then
    return;
  end if;

  perform net.http_post(
    -- Use www: the bare domain redirects, and pg_net would not resend the request.
    url := 'https://www.fusionlcc.com/api/time-clock/reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'clock_out_reminder_token'
      )
    ),
    timeout_milliseconds := 30000
  );
end;
$$;

-- Functions in public are callable through the API unless access is removed.
revoke execute on function public.expected_clock_out_at(timestamptz) from public, anon, authenticated;
revoke execute on function public.gym_day_start() from public, anon, authenticated;
revoke execute on function public.auto_clock_out_staff() from public, anon, authenticated;
revoke execute on function public.clock_out_reminder_due(timestamptz) from public, anon, authenticated;
revoke execute on function public.claim_clock_out_reminders(text) from public, anon, authenticated;
revoke execute on function public.request_clock_out_reminders() from public, anon, authenticated;
grant execute on function public.claim_clock_out_reminders(text) to service_role;

-- pg_cron runs in UTC. Hourly runs reach midnight at the gym all year round and
-- catch up after a missed run. Scheduling an existing name replaces that job.
select cron.schedule('auto-clock-out-staff', '10 * * * *', 'select public.auto_clock_out_staff();');
select cron.schedule('remind-staff-to-clock-out', '*/10 * * * *', 'select public.request_clock_out_reminders();');

notify pgrst, 'reload schema';
