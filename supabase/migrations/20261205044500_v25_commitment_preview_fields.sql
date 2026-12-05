-- V2.5: Backward-compatible optional preview metadata fields for public.commitments
-- Supports Gaya B 2-column cabinet & modern detached floating sheet (Pembekal/Bank, No. Rujukan, Nota).

alter table public.commitments
  add column if not exists provider text check (provider is null or length(trim(provider)) between 1 and 120),
  add column if not exists account_ref text check (account_ref is null or length(trim(account_ref)) between 1 and 80),
  add column if not exists notes text check (notes is null or length(trim(notes)) between 1 and 300);

drop function if exists public.create_uat_commitment(uuid, uuid, text, bigint, date, text, boolean, boolean, smallint);
drop function if exists zaimu_private.create_uat_commitment(uuid, uuid, text, bigint, date, text, boolean, boolean, smallint);

create function zaimu_private.create_uat_commitment(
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
    or p_due < date_trunc('month', today)::date
    or p_due > today + 365
    or p_frequency is null
    or p_frequency not in ('monthly', 'one_off')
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

revoke all on function zaimu_private.create_uat_commitment(uuid, uuid, text, bigint, date, text, boolean, boolean, smallint, text, text, text) from public, anon, authenticated;
grant execute on function zaimu_private.create_uat_commitment(uuid, uuid, text, bigint, date, text, boolean, boolean, smallint, text, text, text) to authenticated;

create function public.create_uat_commitment(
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
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.create_uat_commitment(
    p_household, p_request, p_name, p_amount_sen, p_due, p_frequency, p_variable, p_debit, p_priority,
    p_provider, p_account_ref, p_notes
  );
$$;

revoke all on function public.create_uat_commitment(uuid, uuid, text, bigint, date, text, boolean, boolean, smallint, text, text, text) from public, anon, authenticated;
grant execute on function public.create_uat_commitment(uuid, uuid, text, bigint, date, text, boolean, boolean, smallint, text, text, text) to authenticated;

create function zaimu_private.update_uat_commitment_meta(
  p_household uuid,
  p_commitment uuid,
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
  oldrow public.commitments%rowtype;
  newrow public.commitments%rowtype;
  v_provider text := nullif(trim(coalesce(p_provider, '')), '');
  v_account_ref text := nullif(trim(coalesce(p_account_ref, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if a is null or p_household is null or p_commitment is null then
    raise exception 'Invalid request' using errcode = '22023';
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

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into oldrow
  from public.commitments
  where household_id = p_household and id = p_commitment
  for update;
  if not found then
    raise exception 'Commitment missing' using errcode = '22023';
  end if;

  update public.commitments
  set provider = v_provider,
      account_ref = v_account_ref,
      notes = v_notes
  where household_id = p_household and id = p_commitment
  returning * into newrow;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (p_household, a, 'commitment', p_commitment, 'update', to_jsonb(oldrow), to_jsonb(newrow));

  return p_commitment;
end $$;

revoke all on function zaimu_private.update_uat_commitment_meta(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function zaimu_private.update_uat_commitment_meta(uuid, uuid, text, text, text) to authenticated;

create function public.update_uat_commitment_meta(
  p_household uuid,
  p_commitment uuid,
  p_provider text default null,
  p_account_ref text default null,
  p_notes text default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.update_uat_commitment_meta(
    p_household, p_commitment, p_provider, p_account_ref, p_notes
  );
$$;

revoke all on function public.update_uat_commitment_meta(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.update_uat_commitment_meta(uuid, uuid, text, text, text) to authenticated;
