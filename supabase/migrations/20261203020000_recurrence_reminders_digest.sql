-- W1-A: Custom per-commitment reminders (BR-004), configurable in-app digest settings
-- defaulting to 20:00 MYT (BR-022), sandbox-guarded monthly recurrence generation, and
-- privacy-safe daily digest preview (BR-036). All direct client writes remain closed.

create table public.commitment_reminders (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  commitment_id uuid not null,
  days_before smallint not null check (days_before between 0 and 90),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (household_id, commitment_id, days_before),
  foreign key (household_id, commitment_id) references public.commitments(household_id, id)
);

create index commitment_reminders_commitment_idx
  on public.commitment_reminders(household_id, commitment_id)
  where enabled;

create table public.household_digest_settings (
  household_id uuid primary key references public.households(id),
  enabled boolean not null default true,
  digest_hour smallint not null default 20 check (digest_hour between 0 and 23),
  digest_minute smallint not null default 0 check (digest_minute in (0, 15, 30, 45)),
  timezone text not null default 'Asia/Kuala_Lumpur' check (timezone = 'Asia/Kuala_Lumpur'),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  foreign key (household_id, updated_by) references public.household_members(household_id, user_id)
);

create index household_digest_settings_updated_by_idx
  on public.household_digest_settings(household_id, updated_by)
  where updated_by is not null;

alter table public.commitment_reminders enable row level security;
alter table public.household_digest_settings enable row level security;

revoke all on public.commitment_reminders, public.household_digest_settings
  from public, anon, authenticated;
grant select on public.commitment_reminders, public.household_digest_settings
  to authenticated;

create policy commitment_reminders_read_member
  on public.commitment_reminders
  for select
  to authenticated
  using (
    household_id in (
      select household_id
      from public.household_members
      where user_id = (select auth.uid()) and active
    )
  );

create policy household_digest_settings_read_member
  on public.household_digest_settings
  for select
  to authenticated
  using (
    household_id in (
      select household_id
      from public.household_members
      where user_id = (select auth.uid()) and active
    )
  );

-- BR-004 & BR-031: Both active household members may configure custom reminders (0..90 days, max 5).
create function zaimu_private.set_uat_commitment_reminders(
  p_household uuid,
  p_commitment uuid,
  p_days_before smallint[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_unique_days smallint[];
  v_unique_count integer;
  v_before jsonb;
  v_after jsonb;
  v_count integer;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform 1
  from public.households h
  where h.id = p_household and h.is_uat
  for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1
  from public.household_members m
  where m.household_id = p_household and m.user_id = v_actor and m.active
  for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if p_commitment is null or p_days_before is null then
    raise exception 'Invalid reminder parameters' using errcode = '22023';
  end if;

  if array_ndims(p_days_before) is not null and array_ndims(p_days_before) <> 1 then
    raise exception 'Reminder offsets must be a one-dimensional array' using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(p_days_before) as d(val)
    where d.val is null or d.val < 0 or d.val > 90
  ) then
    raise exception 'Reminder days_before must be between 0 and 90' using errcode = '22023';
  end if;

  select coalesce(array_agg(d.val order by d.val), '{}'::smallint[]), count(*)
  into v_unique_days, v_unique_count
  from (
    select distinct val
    from unnest(p_days_before) as u(val)
  ) d;

  if coalesce(array_length(p_days_before, 1), 0) <> v_unique_count then
    raise exception 'Duplicate reminder offsets are not allowed' using errcode = '22023';
  end if;

  if v_unique_count > 5 then
    raise exception 'At most 5 reminders per commitment' using errcode = '22023';
  end if;

  perform 1
  from public.commitments c
  where c.household_id = p_household and c.id = p_commitment and c.archived_at is null
  for update;
  if not found then
    raise exception 'Commitment not found' using errcode = '22023';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', r.id, 'days_before', r.days_before, 'enabled', r.enabled)
      order by r.days_before
    ),
    '[]'::jsonb
  )
  into v_before
  from public.commitment_reminders r
  where r.household_id = p_household and r.commitment_id = p_commitment;

  delete from public.commitment_reminders r
  where r.household_id = p_household
    and r.commitment_id = p_commitment
    and not (r.days_before = any(v_unique_days));

  insert into public.commitment_reminders(household_id, commitment_id, days_before, enabled)
  select p_household, p_commitment, d, true
  from unnest(v_unique_days) as d
  on conflict (household_id, commitment_id, days_before)
  do update set enabled = true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', r.id, 'days_before', r.days_before, 'enabled', r.enabled)
      order by r.days_before
    ),
    '[]'::jsonb
  ), count(*)
  into v_after, v_count
  from public.commitment_reminders r
  where r.household_id = p_household and r.commitment_id = p_commitment and r.enabled;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (
    p_household,
    v_actor,
    'commitment_reminders',
    p_commitment,
    case when v_before = '[]'::jsonb then 'create' else 'update' end,
    jsonb_build_object('commitment_id', p_commitment, 'reminders', v_before),
    jsonb_build_object('commitment_id', p_commitment, 'reminders', v_after)
  );

  return v_count;
end $$;

revoke all on function zaimu_private.set_uat_commitment_reminders(uuid, uuid, smallint[])
  from public, anon, authenticated;
grant execute on function zaimu_private.set_uat_commitment_reminders(uuid, uuid, smallint[])
  to authenticated;

create function public.set_uat_commitment_reminders(
  p_household uuid,
  p_commitment uuid,
  p_days_before smallint[]
)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.set_uat_commitment_reminders(p_household, p_commitment, p_days_before);
$$;

revoke all on function public.set_uat_commitment_reminders(uuid, uuid, smallint[])
  from public, anon, authenticated;
grant execute on function public.set_uat_commitment_reminders(uuid, uuid, smallint[])
  to authenticated;

-- BR-022 & BR-031: Admin-only configurable in-app digest schedule (Asia/Kuala_Lumpur).
create function zaimu_private.set_uat_digest_settings(
  p_household uuid,
  p_enabled boolean,
  p_hour smallint,
  p_minute smallint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_before public.household_digest_settings%rowtype;
  v_had_before boolean;
  v_after public.household_digest_settings%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform 1
  from public.households h
  where h.id = p_household and h.is_uat
  for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  select m.role
  into v_role
  from public.household_members m
  where m.household_id = p_household and m.user_id = v_actor and m.active
  for share;
  if not found or v_role <> 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_enabled is null
     or p_hour is null
     or p_minute is null
     or p_hour < 0
     or p_hour > 23
     or p_minute not in (0, 15, 30, 45) then
    raise exception 'Invalid digest settings' using errcode = '22023';
  end if;

  select *
  into v_before
  from public.household_digest_settings s
  where s.household_id = p_household
  for update;
  v_had_before := found;

  insert into public.household_digest_settings(
    household_id, enabled, digest_hour, digest_minute, timezone, updated_by, updated_at
  )
  values (
    p_household, p_enabled, p_hour, p_minute, 'Asia/Kuala_Lumpur', v_actor, now()
  )
  on conflict (household_id) do update
    set enabled = excluded.enabled,
        digest_hour = excluded.digest_hour,
        digest_minute = excluded.digest_minute,
        timezone = 'Asia/Kuala_Lumpur',
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
  returning * into v_after;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (
    p_household,
    v_actor,
    'household_digest_settings',
    p_household,
    case when v_had_before then 'update' else 'create' end,
    case when v_had_before then to_jsonb(v_before) else null end,
    to_jsonb(v_after)
  );

  return jsonb_build_object(
    'household_id', v_after.household_id,
    'enabled', v_after.enabled,
    'hour', v_after.digest_hour,
    'minute', v_after.digest_minute,
    'timezone', v_after.timezone,
    'updated_by', v_after.updated_by,
    'updated_at', v_after.updated_at
  );
end $$;

revoke all on function zaimu_private.set_uat_digest_settings(uuid, boolean, smallint, smallint)
  from public, anon, authenticated;
grant execute on function zaimu_private.set_uat_digest_settings(uuid, boolean, smallint, smallint)
  to authenticated;

create function public.set_uat_digest_settings(
  p_household uuid,
  p_enabled boolean,
  p_hour smallint,
  p_minute smallint
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.set_uat_digest_settings(p_household, p_enabled, p_hour, p_minute);
$$;

revoke all on function public.set_uat_digest_settings(uuid, boolean, smallint, smallint)
  from public, anon, authenticated;
grant execute on function public.set_uat_digest_settings(uuid, boolean, smallint, smallint)
  to authenticated;

-- Sandbox-guarded idempotent monthly commitment generation within [current_month - 1m, current_month + 3m].
-- zaimu_private.generate_commitment_month remains revoked from public, anon, and authenticated.
create function zaimu_private.uat_generate_commitment_month(
  p_household uuid,
  p_month date
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_current_month date := date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_created integer;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform 1
  from public.households h
  where h.id = p_household and h.is_uat
  for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1
  from public.household_members m
  where m.household_id = p_household and m.user_id = v_actor and m.active
  for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Month must start on day 1' using errcode = '22023';
  end if;

  if p_month < (v_current_month - interval '1 month')::date
     or p_month > (v_current_month + interval '3 months')::date then
    raise exception 'Month outside allowed sandbox generation window' using errcode = '22023';
  end if;

  v_created := zaimu_private.generate_commitment_month(p_household, p_month);

  if v_created > 0 then
    insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, after_data)
    values (
      p_household,
      v_actor,
      'commitment_generation',
      p_household,
      'create',
      jsonb_build_object('month', p_month, 'created_count', v_created)
    );
  end if;

  return v_created;
end $$;

revoke all on function zaimu_private.uat_generate_commitment_month(uuid, date)
  from public, anon, authenticated;
grant execute on function zaimu_private.uat_generate_commitment_month(uuid, date)
  to authenticated;

create function public.uat_generate_commitment_month(
  p_household uuid,
  p_month date
)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.uat_generate_commitment_month(p_household, p_month);
$$;

revoke all on function public.uat_generate_commitment_month(uuid, date)
  from public, anon, authenticated;
grant execute on function public.uat_generate_commitment_month(uuid, date)
  to authenticated;

-- BR-022 & BR-036: Privacy-safe read-only in-app daily digest preview for today MYT.
-- Exposes only non-sensitive title/category/due_on/days_until/kind; no amounts, bank details,
-- funding splits, or member-private metadata.
create function public.uat_daily_digest_preview(p_household uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_schedule jsonb;
  v_result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.households h
    join public.household_members m on m.household_id = h.id
    where h.id = p_household and h.is_uat and m.user_id = auth.uid() and m.active
  ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'enabled', coalesce(s.enabled, true),
    'hour', coalesce(s.digest_hour, 20),
    'minute', coalesce(s.digest_minute, 0),
    'timezone', coalesce(s.timezone, 'Asia/Kuala_Lumpur')
  )
  into v_schedule
  from (select 1) as d
  left join public.household_digest_settings s on s.household_id = p_household;

  with outstanding as materialized (
    select
      b.id,
      c.name as title,
      cat.name as category,
      b.due_on,
      (b.due_on - v_today)::integer as days_until,
      (b.due_on < v_today) as is_arrears,
      (b.due_on = v_today) as is_due_today,
      (
        b.due_on >= v_today
        and c.archived_at is null
        and exists (
          select 1
          from public.commitment_reminders r
          where r.household_id = b.household_id
            and r.commitment_id = b.commitment_id
            and r.enabled
            and r.days_before = (b.due_on - v_today)
        )
      ) as is_reminder_match
    from public.commitment_balances b
    join public.commitments c
      on c.household_id = b.household_id and c.id = b.commitment_id
    join public.categories cat
      on cat.household_id = c.household_id and cat.id = c.category_id
    where b.household_id = p_household
      and b.outstanding_sen > 0
  ),
  matched as (
    select
      id,
      title,
      category,
      due_on,
      days_until,
      case
        when is_arrears then 'arrears'
        when is_due_today then 'due_today'
        else 'reminder'
      end as kind
    from outstanding
    where is_arrears or is_due_today or is_reminder_match
    order by due_on asc, title asc, id asc
    limit 50
  )
  select jsonb_build_object(
    'version', 1,
    'as_of', v_today,
    'schedule', v_schedule,
    'due_today_count', (select count(*) from outstanding where is_due_today),
    'reminder_match_count', (select count(*) from outstanding where is_reminder_match),
    'arrears_count', (select count(*) from outstanding where is_arrears),
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'title', m.title,
            'category', m.category,
            'due_on', m.due_on,
            'days_until', m.days_until,
            'kind', m.kind
          )
          order by m.due_on asc, m.title asc, m.id asc
        )
        from matched m
      ),
      '[]'::jsonb
    )
  )
  into v_result;

  return v_result;
end $$;

revoke all on function public.uat_daily_digest_preview(uuid)
  from public, anon, authenticated;
grant execute on function public.uat_daily_digest_preview(uuid)
  to authenticated;
