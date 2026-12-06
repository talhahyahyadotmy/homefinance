-- V2.7: Smart Commitments & e-Bill Automation (Fasa 1 + Fasa 2 + Fasa 3)
-- 1) Fasa 1: Auto-generate current month commitment instances (idempotent, fast read pre-check + cron service helper).
-- 2) Fasa 2: Expanded frequencies ('monthly', 'half_yearly', 'annual', 'one_off'), flexible bill amount update before full payment, and safe commitment archiving.
-- 3) Fasa 3: Self-service Gmail e-Bill webhook key management (zaimu_private.household_ebill_keys) + token-authenticated ingestion RPCs matching commitments dynamically via account_ref.

-- Private table storing SHA-256 webhook key hashes per household (never exposed to public/authenticated SELECT or backup snapshots).
create table if not exists zaimu_private.household_ebill_keys (
  household_id uuid primary key references public.households(id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  token_prefix text not null check (length(trim(token_prefix)) between 6 and 32),
  enabled boolean not null default true,
  created_by uuid not null,
  updated_at timestamptz not null default now(),
  last_received_at timestamptz,
  last_matched_name text,
  total_matched_count integer not null default 0
);

revoke all on table zaimu_private.household_ebill_keys from public, anon, authenticated;

-- Expand create_uat_commitment to support half_yearly (e.g. IWK) and annual (e.g. XOX / Cukai) and wider due date window.
create or replace function zaimu_private.create_uat_commitment(
  p_household uuid,
  p_request uuid,
  p_name text,
  p_amount_sen bigint,
  p_due date,
  p_frequency text,
  p_variable boolean,
  p_debit boolean,
  p_priority smallint,
  p_provider text default null,
  p_account_ref text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  c uuid;
  oldrow public.commitments%rowtype;
  newrow public.commitments%rowtype;
  inst public.commitment_instances%rowtype;
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  mode text;
  v_provider text := nullif(trim(coalesce(p_provider, '')), '');
  v_account_ref text := nullif(trim(coalesce(p_account_ref, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if a is null
    or p_request is null
    or p_name is null
    or length(trim(p_name)) not between 1 and 120
    or p_amount_sen is null
    or p_amount_sen <= 0
    or p_amount_sen > 1000000000
    or p_due is null
    or p_due < (date_trunc('year', today)::date - 180)
    or p_due > today + 400
    or p_frequency is null
    or p_frequency not in ('monthly', 'half_yearly', 'annual', 'one_off')
    or p_variable is null
    or p_debit is null
    or p_priority is null
    or p_priority not between 1 and 4
  then
    raise exception 'Invalid commitment' using errcode = '22023';
  end if;

  if v_provider is not null and length(v_provider) > 120 then
    raise exception 'Invalid commitment provider' using errcode = '22023';
  end if;
  if v_account_ref is not null and length(v_account_ref) > 80 then
    raise exception 'Invalid account reference' using errcode = '22023';
  end if;
  if v_notes is not null and length(v_notes) > 300 then
    raise exception 'Invalid commitment notes' using errcode = '22023';
  end if;

  mode := case when p_variable then 'variable' else 'fixed' end;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into oldrow from public.commitments where household_id = p_household and id = p_request;
  if found then
    if oldrow.name = trim(p_name)
      and oldrow.expected_amount_sen = p_amount_sen
      and oldrow.starts_on = p_due
      and oldrow.frequency = p_frequency
      and oldrow.amount_mode = mode
      and oldrow.auto_debit = p_debit
      and oldrow.priority = p_priority
      and oldrow.provider is not distinct from v_provider
      and oldrow.account_ref is not distinct from v_account_ref
      and oldrow.notes is not distinct from v_notes
    then
      return p_request;
    end if;
    raise exception 'Request already used' using errcode = '23505';
  end if;

  select id into c
  from public.categories
  where household_id = p_household
    and archived_at is null
    and name = 'UAT only';
  if c is null then
    select id into c
    from public.categories
    where household_id = p_household and archived_at is null
    order by created_at
    limit 1;
  end if;
  if c is null then
    raise exception 'Sandbox category missing' using errcode = '22023';
  end if;

  insert into public.commitments(
    id, household_id, category_id, name, frequency, amount_mode, expected_amount_sen,
    due_day, starts_on, auto_debit, priority, provider, account_ref, notes
  )
  values (
    p_request, p_household, c, trim(p_name), p_frequency, mode, p_amount_sen,
    extract(day from p_due)::smallint, p_due, p_debit, p_priority, v_provider, v_account_ref, v_notes
  )
  returning * into newrow;

  insert into public.commitment_instances(
    household_id, commitment_id, period_start, due_on, amount_sen, is_estimate, expected_debit
  )
  values (
    p_household, p_request, date_trunc('month', p_due)::date, p_due, p_amount_sen, p_variable, p_debit
  )
  returning * into inst;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, after_data)
  values
    (p_household, a, 'commitment', p_request, 'create', to_jsonb(newrow)),
    (p_household, a, 'commitment_instance', inst.id, 'create', to_jsonb(inst));

  return p_request;
end $$;

-- Allow confirming or adjusting a bill's actual amount whenever new_amount >= already_paid_sen.
create or replace function zaimu_private.confirm_uat_bill(
  p_household uuid,
  p_instance uuid,
  p_amount_sen bigint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  before_row public.commitment_instances%rowtype;
  after_row public.commitment_instances%rowtype;
  v_paid_sen bigint := 0;
begin
  if a is null or p_amount_sen is null or p_amount_sen <= 0 or p_amount_sen > 1000000000000 then
    raise exception 'Invalid amount' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into before_row
  from public.commitment_instances
  where household_id = p_household and id = p_instance
  for update;
  if not found then
    raise exception 'Bill not found' using errcode = '22023';
  end if;

  if not before_row.is_estimate and before_row.amount_sen = p_amount_sen then
    return p_instance;
  end if;

  select coalesce(sum(pa.amount_sen), 0)::bigint into v_paid_sen
  from public.payment_allocations pa
  join public.transactions t on t.household_id = pa.household_id and t.id = pa.transaction_id
  where pa.household_id = p_household
    and pa.commitment_instance_id = p_instance
    and t.deleted_at is null;

  if p_amount_sen < v_paid_sen then
    raise exception 'Bill amount cannot be less than paid allocations' using errcode = '22023';
  end if;

  update public.commitment_instances
  set amount_sen = p_amount_sen,
      is_estimate = false
  where household_id = p_household and id = p_instance
  returning * into after_row;

  -- Keep variable commitment baseline fresh for next month's estimate
  update public.commitments
  set expected_amount_sen = p_amount_sen
  where household_id = p_household
    and id = before_row.commitment_id
    and amount_mode = 'variable';

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (p_household, a, 'commitment_instance', p_instance, 'update', to_jsonb(before_row), to_jsonb(after_row));

  return p_instance;
end $$;

-- Safe archive of a commitment (removes unpaid/unallocated instances while preserving paid history).
create or replace function zaimu_private.archive_uat_commitment(
  p_household uuid,
  p_commitment uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  oldrow public.commitments%rowtype;
  newrow public.commitments%rowtype;
begin
  if a is null or p_household is null or p_commitment is null then
    raise exception 'Invalid request' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then raise exception 'UAT only' using errcode = '42501'; end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;

  select * into oldrow
  from public.commitments
  where household_id = p_household and id = p_commitment
  for update;
  if not found then raise exception 'Commitment missing' using errcode = '22023'; end if;

  if oldrow.archived_at is not null then
    return p_commitment;
  end if;

  delete from public.commitment_instances ci
  where ci.household_id = p_household
    and ci.commitment_id = p_commitment
    and not exists (
      select 1 from public.payment_allocations pa
      where pa.household_id = p_household and pa.commitment_instance_id = ci.id
    );

  update public.commitments
  set archived_at = now()
  where household_id = p_household and id = p_commitment
  returning * into newrow;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (p_household, a, 'commitment', p_commitment, 'soft_delete', to_jsonb(oldrow), to_jsonb(newrow));

  return p_commitment;
end $$;

revoke all on function zaimu_private.archive_uat_commitment(uuid, uuid) from public, anon, authenticated;
grant execute on function zaimu_private.archive_uat_commitment(uuid, uuid) to authenticated;

create or replace function public.archive_uat_commitment(p_household uuid, p_commitment uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select zaimu_private.archive_uat_commitment(p_household, p_commitment);
$$;
revoke all on function public.archive_uat_commitment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.archive_uat_commitment(uuid, uuid) to authenticated;

-- Fasa 1: Fast idempotent auto-generation of current month's commitment instances on page visit.
create or replace function zaimu_private.ensure_uat_current_month_bills(p_household uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_month date := date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_missing boolean := false;
  v_created integer := 0;
begin
  if v_actor is null or p_household is null then
    return 0;
  end if;

  if not exists (
    select 1
    from public.households h
    join public.household_members m on m.household_id = h.id
    where h.id = p_household and h.is_uat and m.user_id = v_actor and m.active
  ) then
    return 0;
  end if;

  -- Fast unlocked check: only take household write lock if at least 1 active commitment lacks an instance for v_month.
  with scheduled as (
    select
      c.id,
      c.starts_on,
      c.ends_on,
      c.frequency,
      (extract(year from age(v_month, date_trunc('month', c.starts_on)::date)) * 12
        + extract(month from age(v_month, date_trunc('month', c.starts_on)::date)))::int as month_offset,
      (v_month + (least(
        coalesce(c.due_day, extract(day from c.starts_on)::int),
        extract(day from (v_month + interval '1 month - 1 day'))::int
      ) - 1))::date as due_date
    from public.commitments c
    where c.household_id = p_household
      and c.archived_at is null
      and c.starts_on < (v_month + interval '1 month')::date
      and not exists (
        select 1 from public.commitment_instances ci
        where ci.household_id = p_household
          and ci.commitment_id = c.id
          and ci.period_start = v_month
      )
  )
  select exists (
    select 1 from scheduled s
    where s.due_date >= s.starts_on
      and (s.ends_on is null or s.due_date <= s.ends_on)
      and (
        s.frequency = 'monthly'
        or (s.frequency = 'installment' and s.ends_on is not null)
        or (s.frequency = 'annual' and s.month_offset % 12 = 0)
        or (s.frequency = 'half_yearly' and s.month_offset % 6 = 0)
        or (s.frequency = 'one_off' and s.month_offset = 0)
      )
  ) into v_missing;

  if not v_missing then
    return 0;
  end if;

  v_created := zaimu_private.generate_commitment_month(p_household, v_month);
  return v_created;
end $$;

revoke all on function zaimu_private.ensure_uat_current_month_bills(uuid) from public, anon, authenticated;
grant execute on function zaimu_private.ensure_uat_current_month_bills(uuid) to authenticated;

create or replace function public.ensure_uat_current_month_bills(p_household uuid)
returns integer language sql security invoker set search_path = '' as $$
  select zaimu_private.ensure_uat_current_month_bills(p_household);
$$;
revoke all on function public.ensure_uat_current_month_bills(uuid) from public, anon, authenticated;
grant execute on function public.ensure_uat_current_month_bills(uuid) to authenticated;

-- Service-role helper for daily cron so bills generate on the 1st even before anyone opens the app.
create or replace function public.service_ensure_all_current_month_bills()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_total integer := 0;
  r record;
begin
  for r in select id from public.households where is_uat loop
    v_total := v_total + zaimu_private.generate_commitment_month(r.id, v_month);
  end loop;
  return v_total;
end $$;

revoke all on function public.service_ensure_all_current_month_bills() from public, anon, authenticated;
grant execute on function public.service_ensure_all_current_month_bills() to service_role;

-- Fasa 3: Self-service e-Bill Webhook status & Admin key rotation
create or replace function zaimu_private.get_uat_ebill_webhook_status(p_household uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  k zaimu_private.household_ebill_keys%rowtype;
  v_tracked integer := 0;
begin
  if v_actor is null or p_household is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.households h
    join public.household_members m on m.household_id = h.id
    where h.id = p_household and h.is_uat and m.user_id = v_actor and m.active
  ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select count(*)::int into v_tracked
  from public.commitments c
  where c.household_id = p_household
    and c.archived_at is null
    and c.account_ref is not null
    and length(trim(c.account_ref)) > 0;

  select * into k
  from zaimu_private.household_ebill_keys
  where household_id = p_household;

  if not found then
    return jsonb_build_object(
      'configured', false,
      'enabled', false,
      'token_prefix', null,
      'updated_at', null,
      'last_received_at', null,
      'last_matched_name', null,
      'total_matched_count', 0,
      'tracked_commitments_count', v_tracked
    );
  end if;

  return jsonb_build_object(
    'configured', true,
    'enabled', k.enabled,
    'token_prefix', k.token_prefix,
    'updated_at', k.updated_at,
    'last_received_at', k.last_received_at,
    'last_matched_name', k.last_matched_name,
    'total_matched_count', k.total_matched_count,
    'tracked_commitments_count', v_tracked
  );
end $$;

revoke all on function zaimu_private.get_uat_ebill_webhook_status(uuid) from public, anon, authenticated;
grant execute on function zaimu_private.get_uat_ebill_webhook_status(uuid) to authenticated;

create or replace function public.get_uat_ebill_webhook_status(p_household uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select zaimu_private.get_uat_ebill_webhook_status(p_household);
$$;
revoke all on function public.get_uat_ebill_webhook_status(uuid) from public, anon, authenticated;
grant execute on function public.get_uat_ebill_webhook_status(uuid) to authenticated;

create or replace function zaimu_private.admin_manage_ebill_webhook(
  p_household uuid,
  p_action text,
  p_new_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_hash text;
  v_prefix text;
  k zaimu_private.household_ebill_keys%rowtype;
begin
  if v_actor is null or p_household is null or p_action is null or p_action not in ('rotate', 'enable', 'disable') then
    raise exception 'Invalid request' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then raise exception 'UAT only' using errcode = '42501'; end if;

  select m.role into v_role
  from public.household_members m
  where m.household_id = p_household and m.user_id = v_actor and m.active
  for share;
  if not found or v_role <> 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_action = 'rotate' then
    if p_new_token is null or length(trim(p_new_token)) not between 32 and 128 then
      raise exception 'Invalid webhook token' using errcode = '22023';
    end if;
    v_hash := encode(pg_catalog.sha256(convert_to(trim(p_new_token), 'UTF8')), 'hex');
    v_prefix := left(trim(p_new_token), 14) || '…';

    insert into zaimu_private.household_ebill_keys(
      household_id, token_hash, token_prefix, enabled, created_by, updated_at
    )
    values (p_household, v_hash, v_prefix, true, v_actor, now())
    on conflict (household_id) do update
      set token_hash = excluded.token_hash,
          token_prefix = excluded.token_prefix,
          enabled = true,
          created_by = excluded.created_by,
          updated_at = now()
    returning * into k;

    insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, after_data)
    values (
      p_household,
      v_actor,
      'ebill_webhook',
      p_household,
      'update',
      jsonb_build_object('action', 'rotate', 'token_prefix', k.token_prefix, 'enabled', k.enabled)
    );
  else
    update zaimu_private.household_ebill_keys
    set enabled = (p_action = 'enable'),
        updated_at = now()
    where household_id = p_household
    returning * into k;

    if not found then
      raise exception 'Webhook key not configured yet' using errcode = '22023';
    end if;

    insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, after_data)
    values (
      p_household,
      v_actor,
      'ebill_webhook',
      p_household,
      'update',
      jsonb_build_object('action', p_action, 'enabled', k.enabled)
    );
  end if;

  return zaimu_private.get_uat_ebill_webhook_status(p_household);
end $$;

revoke all on function zaimu_private.admin_manage_ebill_webhook(uuid, text, text) from public, anon, authenticated;
grant execute on function zaimu_private.admin_manage_ebill_webhook(uuid, text, text) to authenticated;

create or replace function public.admin_manage_ebill_webhook(
  p_household uuid,
  p_action text,
  p_new_token text default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select zaimu_private.admin_manage_ebill_webhook(p_household, p_action, p_new_token);
$$;
revoke all on function public.admin_manage_ebill_webhook(uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_manage_ebill_webhook(uuid, text, text) to authenticated;

-- Token-authenticated lookup of active commitments with account_ref for dynamic webhook matching.
create or replace function public.ebill_list_targets_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_household uuid;
  v_items jsonb;
begin
  if p_token is null or length(trim(p_token)) not between 32 and 128 then
    raise exception 'Invalid webhook token' using errcode = '42501';
  end if;

  v_hash := encode(pg_catalog.sha256(convert_to(trim(p_token), 'UTF8')), 'hex');

  select k.household_id into v_household
  from zaimu_private.household_ebill_keys k
  join public.households h on h.id = k.household_id
  where k.token_hash = v_hash and k.enabled and h.is_uat;

  if v_household is null then
    raise exception 'Unauthorized webhook token' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'provider', c.provider,
        'account_ref', c.account_ref,
        'due_day', c.due_day,
        'frequency', c.frequency
      )
      order by c.priority, c.name
    ),
    '[]'::jsonb
  )
  into v_items
  from public.commitments c
  where c.household_id = v_household
    and c.archived_at is null
    and c.account_ref is not null
    and length(trim(c.account_ref)) > 0;

  return jsonb_build_object(
    'household_id', v_household,
    'commitments', v_items
  );
end $$;

revoke all on function public.ebill_list_targets_by_token(text) from public;
grant execute on function public.ebill_list_targets_by_token(text) to anon, authenticated, service_role;

-- Token-authenticated atomic upsert/confirm of a matched commitment's bill instance.
create or replace function public.ebill_apply_bill_by_token(
  p_token text,
  p_commitment_id uuid,
  p_amount_sen bigint,
  p_due_on date default null,
  p_source text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_household uuid;
  c public.commitments%rowtype;
  inst public.commitment_instances%rowtype;
  after_inst public.commitment_instances%rowtype;
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_period date;
  v_due date;
  v_paid_sen bigint := 0;
  v_status text := 'updated';
begin
  if p_token is null or length(trim(p_token)) not between 32 and 128 then
    raise exception 'Invalid webhook token' using errcode = '42501';
  end if;
  if p_commitment_id is null or p_amount_sen is null or p_amount_sen <= 0 or p_amount_sen > 1000000000 then
    raise exception 'Invalid e-Bill payload' using errcode = '22023';
  end if;

  v_hash := encode(pg_catalog.sha256(convert_to(trim(p_token), 'UTF8')), 'hex');

  select k.household_id into v_household
  from zaimu_private.household_ebill_keys k
  join public.households h on h.id = k.household_id
  where k.token_hash = v_hash and k.enabled and h.is_uat
  for update of h;

  if v_household is null then
    raise exception 'Unauthorized webhook token' using errcode = '42501';
  end if;

  select * into c
  from public.commitments
  where household_id = v_household and id = p_commitment_id and archived_at is null
  for update;

  if not found then
    raise exception 'Commitment not found' using errcode = '22023';
  end if;

  v_period := date_trunc('month', coalesce(p_due_on, today))::date;
  if v_period < (date_trunc('month', today)::date - interval '2 months')::date
     or v_period > (date_trunc('month', today)::date + interval '12 months')::date then
    v_period := date_trunc('month', today)::date;
  end if;

  v_due := coalesce(
    p_due_on,
    (v_period + (least(
      coalesce(c.due_day, extract(day from c.starts_on)::int),
      extract(day from (v_period + interval '1 month - 1 day'))::int
    ) - 1))::date
  );

  select * into inst
  from public.commitment_instances
  where household_id = v_household
    and commitment_id = c.id
    and period_start = v_period
  for update;

  if not found then
    insert into public.commitment_instances(
      household_id, commitment_id, period_start, due_on, amount_sen, is_estimate, expected_debit
    )
    values (
      v_household, c.id, v_period, v_due, p_amount_sen, false, c.auto_debit
    )
    returning * into after_inst;
    v_status := 'created';
  else
    select coalesce(sum(pa.amount_sen), 0)::bigint into v_paid_sen
    from public.payment_allocations pa
    join public.transactions t on t.household_id = pa.household_id and t.id = pa.transaction_id
    where pa.household_id = v_household
      and pa.commitment_instance_id = inst.id
      and t.deleted_at is null;

    if not inst.is_estimate and v_paid_sen >= inst.amount_sen then
      after_inst := inst;
      v_status := 'already_paid';
    elsif p_amount_sen < v_paid_sen then
      after_inst := inst;
      v_status := 'skipped_below_paid';
    elsif not inst.is_estimate and inst.amount_sen = p_amount_sen and (p_due_on is null or inst.due_on = p_due_on) then
      after_inst := inst;
      v_status := 'unchanged';
    else
      update public.commitment_instances
      set amount_sen = p_amount_sen,
          is_estimate = false,
          due_on = coalesce(p_due_on, due_on)
      where household_id = v_household and id = inst.id
      returning * into after_inst;
      v_status := 'updated';
    end if;
  end if;

  if v_status in ('created', 'updated') and c.amount_mode = 'variable' then
    update public.commitments
    set expected_amount_sen = p_amount_sen
    where household_id = v_household and id = c.id;
  end if;

  update zaimu_private.household_ebill_keys
  set last_received_at = now(),
      last_matched_name = c.name,
      total_matched_count = total_matched_count + case when v_status in ('created', 'updated') then 1 else 0 end
  where household_id = v_household;

  if v_status in ('created', 'updated') then
    insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
    values (
      v_household,
      null,
      'commitment_instance',
      after_inst.id,
      case when v_status = 'created' then 'create' else 'update' end,
      case when inst.id is not null then to_jsonb(inst) else null end,
      to_jsonb(after_inst) || jsonb_build_object('via', 'ebill_webhook', 'source', left(coalesce(p_source, ''), 120))
    );
  end if;

  return jsonb_build_object(
    'status', v_status,
    'household_id', v_household,
    'instance_id', after_inst.id,
    'commitment_id', c.id,
    'commitment_name', c.name,
    'amount_sen', after_inst.amount_sen,
    'due_on', after_inst.due_on
  );
end $$;

revoke all on function public.ebill_apply_bill_by_token(text, uuid, bigint, date, text) from public;
grant execute on function public.ebill_apply_bill_by_token(text, uuid, bigint, date, text) to anon, authenticated, service_role;
