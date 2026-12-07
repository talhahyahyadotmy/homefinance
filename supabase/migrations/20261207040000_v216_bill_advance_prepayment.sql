-- V2.16: Atomic Advance Bill Prepayment (2..12 months) in a single cash transaction.
-- Creates ONE cash transaction today (total = per_month_sen * months) and allocates
-- per_month_sen across the current month + (months - 1) future commitment_instances
-- so future months are marked paid cleanly with zero double-counting.

create or replace function zaimu_private.record_advance_bill_payment(
  p_household_id uuid,
  p_instance_id uuid,
  p_request_id uuid,
  p_per_month_sen bigint,
  p_months integer,
  p_occurred_on date,
  p_paid_by uuid,
  p_funding jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_instance public.commitment_instances%rowtype;
  v_comm public.commitments%rowtype;
  v_existing public.transactions%rowtype;
  v_total_sen bigint;
  v_id uuid;
  v_split numeric := 0;
  v_key text;
  v_value text;
  v_i integer;
  v_period_start date;
  v_last_day integer;
  v_due_day integer;
  v_due_on date;
  v_target_id uuid;
  v_paid numeric;
  v_instance_ids uuid[] := '{}';
begin
  if v_actor is null
    or p_household_id is null
    or p_instance_id is null
    or p_request_id is null
    or p_paid_by is null
    or p_occurred_on is null
    or p_per_month_sen is null
    or p_per_month_sen <= 0
    or p_per_month_sen > 1000000000000
    or p_months is null
    or p_months not between 2 and 12
  then
    raise exception 'Invalid advance payment parameters' using errcode = '22023';
  end if;

  v_total_sen := p_per_month_sen * p_months;
  if v_total_sen <= 0 or v_total_sen > 1000000000000 then
    raise exception 'Invalid advance payment total' using errcode = '22023';
  end if;

  if p_occurred_on > (now() at time zone 'Asia/Kuala_Lumpur')::date then
    raise exception 'Payment date cannot be in the future' using errcode = '22023';
  end if;

  perform 1 from public.households h where h.id = p_household_id and h.is_uat for update;
  if not found then
    raise exception 'Only UAT payments enabled' using errcode = '42501';
  end if;

  perform 1 from public.household_members m
  where m.household_id = p_household_id and m.user_id = v_actor and m.active for share;
  if not found then
    raise exception 'Household access denied' using errcode = '42501';
  end if;

  perform 1 from public.household_members m
  where m.household_id = p_household_id and m.user_id = p_paid_by and m.active for share;
  if not found then
    raise exception 'Payer must be active household member' using errcode = '42501';
  end if;

  if p_funding is null or jsonb_typeof(p_funding) <> 'object' or p_funding = '{}'::jsonb then
    raise exception 'Funding splits required' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_each(p_funding)) > 50 then
    raise exception 'Too many funding splits' using errcode = '22023';
  end if;

  for v_key, v_value in select key, value from jsonb_each_text(p_funding) loop
    if v_key is null
      or v_key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or v_value is null
      or v_value !~ '^[1-9][0-9]{0,12}$'
      or jsonb_typeof(p_funding->v_key) <> 'number'
    then
      raise exception 'Invalid funding split' using errcode = '22023';
    end if;
    v_split := v_split + v_value::numeric;
  end loop;
  if v_split <> v_total_sen then
    raise exception 'Funding total must equal advance payment' using errcode = '22023';
  end if;

  -- Idempotent retry check
  select * into v_existing
  from public.transactions t
  where t.household_id = p_household_id and t.request_id = p_request_id;
  if found then
    if v_existing.recorded_by = v_actor
      and v_existing.kind = 'commitment_payment'
      and v_existing.deleted_at is null
      and v_existing.amount_sen = v_total_sen
      and v_existing.occurred_on = p_occurred_on
    then
      return v_existing.id;
    end if;
    raise exception 'Request ID already used with different payment' using errcode = '23505';
  end if;

  select * into v_instance
  from public.commitment_instances i
  where i.household_id = p_household_id and i.id = p_instance_id
  for update;
  if not found then
    raise exception 'Commitment instance not found' using errcode = '22023';
  end if;

  select * into v_comm
  from public.commitments c
  where c.household_id = p_household_id and c.id = v_instance.commitment_id
  for share;
  if not found then
    raise exception 'Commitment not found' using errcode = '22023';
  end if;

  for v_key in select key from jsonb_each(p_funding) order by key loop
    perform 1 from public.funding_sources f
    where f.household_id = p_household_id and f.id = v_key::uuid and f.archived_at is null
    for share;
    if not found then
      raise exception 'Invalid household funding source' using errcode = '42501';
    end if;
  end loop;

  -- Confirm current instance if estimate, and verify current month is unpaid
  if v_instance.is_estimate then
    update public.commitment_instances
    set amount_sen = p_per_month_sen, is_estimate = false
    where household_id = p_household_id and id = p_instance_id;
  end if;

  select coalesce(sum(a.amount_sen), 0) into v_paid
  from public.payment_allocations a
  join public.transactions t
    on t.household_id = a.household_id and t.id = a.transaction_id
  where a.household_id = p_household_id
    and a.commitment_instance_id = p_instance_id
    and t.deleted_at is null
    and t.kind in ('expense', 'commitment_payment', 'debt_repayment');
  if v_paid + p_per_month_sen > (case when v_instance.is_estimate then p_per_month_sen else v_instance.amount_sen end) then
    raise exception 'Current month payment exceeds bill balance' using errcode = '22023';
  end if;

  -- Create ONE single cash transaction for the entire advance payment
  insert into public.transactions (
    household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id
  )
  values (
    p_household_id,
    v_comm.category_id,
    v_actor,
    p_paid_by,
    'commitment_payment',
    v_total_sen,
    p_occurred_on,
    v_comm.name || ' (Bayaran Awal ' || p_months || ' bln)',
    p_request_id
  )
  returning id into v_id;

  insert into public.contributions (household_id, transaction_id, funding_source_id, amount_sen)
  select p_household_id, v_id, key::uuid, value::bigint
  from jsonb_each_text(p_funding);

  -- Allocate current month (i = 0) and upsert + allocate future months (i = 1 .. p_months - 1)
  v_due_day := coalesce(v_comm.due_day, extract(day from v_instance.due_on)::integer, 1);

  for v_i in 0 .. (p_months - 1) loop
    if v_i = 0 then
      v_target_id := p_instance_id;
    else
      v_period_start := (v_instance.period_start + make_interval(months => v_i))::date;
      v_last_day := extract(day from (date_trunc('month', v_period_start) + interval '1 month - 1 day'))::integer;
      v_due_on := (date_trunc('month', v_period_start)::date + (least(v_due_day, v_last_day) - 1));

      select id into v_target_id
      from public.commitment_instances
      where household_id = p_household_id
        and commitment_id = v_instance.commitment_id
        and period_start = v_period_start
      for update;

      if not found then
        insert into public.commitment_instances (
          household_id, commitment_id, period_start, due_on, amount_sen, is_estimate, expected_debit
        )
        values (
          p_household_id, v_instance.commitment_id, v_period_start, v_due_on, p_per_month_sen, false, v_instance.expected_debit
        )
        returning id into v_target_id;
      else
        update public.commitment_instances
        set amount_sen = greatest(amount_sen, p_per_month_sen), is_estimate = false
        where household_id = p_household_id and id = v_target_id;
      end if;
    end if;

    insert into public.payment_allocations (household_id, transaction_id, commitment_instance_id, amount_sen)
    values (p_household_id, v_id, v_target_id, p_per_month_sen);

    v_instance_ids := array_append(v_instance_ids, v_target_id);
  end loop;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, after_data)
  select
    p_household_id,
    v_actor,
    'transaction',
    v_id,
    'create',
    jsonb_build_object(
      'transaction', to_jsonb(t),
      'advance_months', p_months,
      'per_month_sen', p_per_month_sen,
      'commitment_instance_ids', v_instance_ids,
      'funding', p_funding
    )
  from public.transactions t
  where t.id = v_id;

  return v_id;
end $$;

revoke all on function zaimu_private.record_advance_bill_payment(uuid, uuid, uuid, bigint, integer, date, uuid, jsonb) from public, anon, authenticated;
grant execute on function zaimu_private.record_advance_bill_payment(uuid, uuid, uuid, bigint, integer, date, uuid, jsonb) to authenticated;

create or replace function public.record_advance_bill_payment(
  p_household_id uuid,
  p_instance_id uuid,
  p_request_id uuid,
  p_per_month_sen bigint,
  p_months integer,
  p_occurred_on date,
  p_paid_by uuid,
  p_funding jsonb
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.record_advance_bill_payment(
    p_household_id, p_instance_id, p_request_id, p_per_month_sen, p_months, p_occurred_on, p_paid_by, p_funding
  );
$$;

revoke all on function public.record_advance_bill_payment(uuid, uuid, uuid, bigint, integer, date, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_advance_bill_payment(uuid, uuid, uuid, bigint, integer, date, uuid, jsonb) to authenticated;
