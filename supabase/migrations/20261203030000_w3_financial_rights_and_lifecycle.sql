-- W3 Financial Rights (BR-031), External Funding Split (BR-010), Linked Atomic Lifecycle,
-- Internal Transfers/Savings (BR-011), and Debt Statement Reconciliation (BR-008).
-- All writes remain UAT-sandbox-only behind audited atomic RPCs.

-- 1. BR-031 Equal Financial Rights & BR-010 External Funding on manual_uat_transaction
create or replace function zaimu_private.manual_uat_transaction(
  p_household uuid,
  p_id uuid,
  p_action text,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  r text;
  oldrow public.transactions%rowtype;
  newrow public.transactions%rowtype;
  nm text;
  k text;
  dt date;
  amt bigint;
  personal bigint;
  ext bigint := 0;
  joint_amt bigint := 0;
  payer uuid;
  own uuid;
  joint uuid;
  ext_src uuid;
  cat uuid;
  rev bigint;
  d public.debt_settlements%rowtype;
  remaining numeric;
  linked boolean := false;
  before_funds jsonb := '{}'::jsonb;
  after_funds jsonb := '{}'::jsonb;
  old_personal bigint := 0;
  old_joint bigint := 0;
  old_ext bigint := 0;
  old_total_funds bigint := 0;
  ext_raw text;
begin
  if a is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_household is null or p_id is null or p_action is null or p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid request' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  select role into r
  from public.household_members
  where household_id = p_household and user_id = a and active
  for share;
  if not found or (p_action = 'restore' and r <> 'admin') then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if p_action = 'create' then
    select * into oldrow
    from public.transactions
    where household_id = p_household and request_id = p_id
    for update;
  else
    select * into oldrow
    from public.transactions
    where household_id = p_household and id = p_id
    for update;
    if not found then
      raise exception 'Transaction missing' using errcode = '22023';
    end if;
  end if;

  if p_action in ('create', 'edit') then
    nm := trim(p_payload->>'description');
    k := p_payload->>'kind';
    if coalesce(p_payload->>'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or coalesce(p_payload->>'amount_sen', '') !~ '^[0-9]{1,10}$'
      or coalesce(p_payload->>'personal_sen', '') !~ '^[0-9]{1,10}$'
    then
      raise exception 'Invalid manual transaction' using errcode = '22023';
    end if;

    dt := (p_payload->>'date')::date;
    amt := (p_payload->>'amount_sen')::bigint;
    personal := (p_payload->>'personal_sen')::bigint;

    if (p_payload ? 'external_sen') and jsonb_typeof(p_payload->'external_sen') <> 'null' then
      ext_raw := trim(coalesce(p_payload->>'external_sen', ''));
      if ext_raw = '' then
        ext := 0;
      elsif ext_raw !~ '^[0-9]{1,10}$' then
        raise exception 'Invalid manual transaction' using errcode = '22023';
      else
        ext := ext_raw::bigint;
      end if;
    else
      ext := 0;
    end if;

    if nm is null
      or length(nm) not between 1 and 240
      or k is null
      or k not in ('expense', 'income')
      or dt is null
      or dt > (now() at time zone 'Asia/Kuala_Lumpur')::date
      or amt is null
      or amt not between 1 and 1000000000
      or personal is null
      or personal < 0
      or ext is null
      or ext < 0
      or personal + ext > amt
      or (k = 'income' and (personal <> 0 or ext <> 0))
    then
      raise exception 'Invalid manual transaction' using errcode = '22023';
    end if;

    joint_amt := case when k = 'expense' then amt - personal - ext else 0 end;

    if k = 'expense' then
      payer := case when p_action = 'edit' then coalesce(oldrow.paid_by, oldrow.recorded_by) else a end;
      select id into own
      from public.funding_sources
      where household_id = p_household
        and owner_kind = 'member'
        and owner_user_id = payer
        and archived_at is null
      order by id
      limit 1;
      select id into joint
      from public.funding_sources
      where household_id = p_household
        and owner_kind = 'joint'
        and archived_at is null
      order by id
      limit 1;
      if (personal > 0 and own is null) or (joint_amt > 0 and joint is null) then
        raise exception 'Sync funding' using errcode = '22023';
      end if;
    end if;

    select id into cat
    from public.categories
    where household_id = p_household and name = 'UAT only' and archived_at is null;
  end if;

  if oldrow.id is not null then
    linked := exists (select 1 from public.maintenance_services where household_id = p_household and transaction_id = oldrow.id)
      or exists (select 1 from public.shopping_lists where household_id = p_household and transaction_id = oldrow.id)
      or exists (select 1 from public.payment_allocations where household_id = p_household and transaction_id = oldrow.id)
      or exists (select 1 from public.debt_settlements where household_id = p_household and transaction_id = oldrow.id);

    select coalesce(jsonb_object_agg(funding_source_id::text, amount_sen), '{}'::jsonb)
    into before_funds
    from public.contributions
    where household_id = p_household and transaction_id = oldrow.id;
  end if;

  if p_action = 'create' then
    if oldrow.id is not null then
      select
        coalesce(sum(c.amount_sen) filter (where f.owner_kind = 'member' and f.owner_user_id = a), 0),
        coalesce(sum(c.amount_sen) filter (where f.owner_kind = 'joint'), 0),
        coalesce(sum(c.amount_sen) filter (where f.owner_kind = 'external'), 0),
        coalesce(sum(c.amount_sen), 0)
      into old_personal, old_joint, old_ext, old_total_funds
      from public.contributions c
      join public.funding_sources f
        on f.household_id = c.household_id and f.id = c.funding_source_id
      where c.household_id = p_household and c.transaction_id = oldrow.id;

      if not linked
        and oldrow.deleted_at is null
        and oldrow.recorded_by = a
        and oldrow.description = nm
        and oldrow.kind = k
        and oldrow.occurred_on = dt
        and oldrow.amount_sen = amt
        and old_personal = personal
        and old_joint = joint_amt
        and old_ext = (case when k = 'expense' then ext else 0 end)
        and old_total_funds = (case when k = 'expense' then amt else 0 end)
      then
        return oldrow.id;
      end if;
      raise exception 'Request reused' using errcode = '23505';
    end if;

    insert into public.transactions(
      household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id
    )
    values (
      p_household, cat, a, case when k = 'expense' then a else null end, k, amt, dt, nm, p_id
    )
    returning * into newrow;
  elsif p_action = 'edit' then
    if coalesce(p_payload->>'revision', '') !~ '^[0-9]{1,18}$' then
      raise exception 'Edit unavailable or stale' using errcode = '22023';
    end if;
    rev := (p_payload->>'revision')::bigint;

    -- BR-031: Both active household members have equal financial edit rights on standalone
    -- manual expense/income transactions; original recorded_by is preserved unchanged.
    if linked
      or oldrow.kind not in ('expense', 'income')
      or oldrow.kind <> k
      or oldrow.deleted_at is not null
      or rev is distinct from oldrow.revision
    then
      raise exception 'Edit unavailable or stale' using errcode = '22023';
    end if;

    update public.transactions
    set description = nm,
        amount_sen = amt,
        occurred_on = dt,
        revision = revision + 1
    where household_id = p_household and id = p_id
    returning * into newrow;

    delete from public.contributions
    where household_id = p_household and transaction_id = p_id;
  elsif p_action in ('soft_delete', 'restore') then
    if oldrow.kind = 'commitment_payment' then
      return zaimu_private.manage_uat_payment(p_household, p_id, p_action);
    end if;
    if exists (select 1 from public.maintenance_services where household_id = p_household and transaction_id = p_id)
      or exists (select 1 from public.shopping_lists where household_id = p_household and transaction_id = p_id)
      or exists (select 1 from public.payment_allocations where household_id = p_household and transaction_id = p_id)
    then
      raise exception 'Linked record must be managed through its module' using errcode = '22023';
    end if;
    if oldrow.kind not in ('expense', 'income', 'debt_repayment', 'receivable_collection', 'transfer', 'savings') then
      raise exception 'Unsupported kind' using errcode = '22023';
    end if;

    if p_action = 'soft_delete' then
      if oldrow.deleted_at is not null then
        return p_id;
      end if;
      update public.transactions
      set deleted_at = now(), deleted_by = a, revision = revision + 1
      where household_id = p_household and id = p_id
      returning * into newrow;
    else
      if oldrow.deleted_at is null then
        return p_id;
      end if;
      if oldrow.deleted_at <= now() - interval '14 days' then
        raise exception 'Restore expired' using errcode = '22023';
      end if;
      if oldrow.kind in ('debt_repayment', 'receivable_collection') then
        select * into d
        from public.debt_settlements
        where household_id = p_household and transaction_id = p_id;
        if not found or d.principal_sen + d.interest_sen <> oldrow.amount_sen then
          raise exception 'Invalid debt allocation' using errcode = '22023';
        end if;
        select remaining_principal_sen into remaining
        from public.debt_balances
        where household_id = p_household and id = d.debt_id;
        if remaining is null or d.principal_sen > remaining then
          raise exception 'Restore exceeds debt principal' using errcode = '22023';
        end if;
      end if;
      if oldrow.kind in ('expense', 'debt_repayment')
        and (
          select coalesce(sum(amount_sen), 0)
          from public.contributions
          where household_id = p_household and transaction_id = p_id
        ) <> oldrow.amount_sen
      then
        raise exception 'Invalid funding' using errcode = '22023';
      end if;
      update public.transactions
      set deleted_at = null, deleted_by = null, revision = revision + 1
      where household_id = p_household and id = p_id
      returning * into newrow;
    end if;
  else
    raise exception 'Unknown action' using errcode = '22023';
  end if;

  if p_action in ('create', 'edit') and k = 'expense' then
    if ext > 0 then
      select id into ext_src
      from public.funding_sources
      where household_id = p_household
        and owner_kind = 'external'
        and archived_at is null
      order by id
      limit 1;
      if ext_src is null then
        insert into public.funding_sources(household_id, name, owner_kind, owner_user_id)
        values (p_household, 'External funds (UAT)', 'external', null)
        returning id into ext_src;
      end if;
    end if;

    if personal > 0 then
      insert into public.contributions(household_id, transaction_id, funding_source_id, amount_sen)
      values (p_household, newrow.id, own, personal);
    end if;
    if ext > 0 then
      insert into public.contributions(household_id, transaction_id, funding_source_id, amount_sen)
      values (p_household, newrow.id, ext_src, ext);
    end if;
    if joint_amt > 0 then
      insert into public.contributions(household_id, transaction_id, funding_source_id, amount_sen)
      values (p_household, newrow.id, joint, joint_amt);
    end if;
  end if;

  select coalesce(jsonb_object_agg(funding_source_id::text, amount_sen), '{}'::jsonb)
  into after_funds
  from public.contributions
  where household_id = p_household and transaction_id = newrow.id;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (
    p_household,
    a,
    'transaction',
    newrow.id,
    case when p_action = 'edit' then 'update' else p_action end,
    case when oldrow.id is null then null else to_jsonb(oldrow) || jsonb_build_object('funding', before_funds) end,
    to_jsonb(newrow) || jsonb_build_object('funding', after_funds)
  );

  return newrow.id;
end $$;

revoke all on function zaimu_private.manual_uat_transaction(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function zaimu_private.manual_uat_transaction(uuid, uuid, text, jsonb) to authenticated;
revoke all on function public.manual_uat_transaction(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.manual_uat_transaction(uuid, uuid, text, jsonb) to authenticated;

-- 2. Linked Atomic Lifecycle RPC (shopping_lists & maintenance_services invoices)
-- Keeps the parent transaction_id link intact during soft_delete so:
-- - finance_report_rows & shopping_price_history exclude soft-deleted rows via t.deleted_at is null
-- - financial_calendar / financial_forecast do not double-count recycled invoices as unpaid
-- - pay_uat_service / shopping_uat block duplicate payment while the invoice sits in the 14-day recycle bin
-- - uat_transaction_manager preserves protected_link = true for Admin-only 14-day restore.
create function zaimu_private.manage_uat_linked_transaction(
  p_household uuid,
  p_transaction uuid,
  p_action text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  r text;
  oldrow public.transactions%rowtype;
  newrow public.transactions%rowtype;
  ms public.maintenance_services%rowtype;
  sl public.shopping_lists%rowtype;
  link_type text;
  link_id uuid;
  funds_json jsonb := '{}'::jsonb;
begin
  if a is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_household is null or p_transaction is null or p_action is null or p_action not in ('soft_delete', 'restore') then
    raise exception 'Invalid action' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  select role into r
  from public.household_members
  where household_id = p_household and user_id = a and active
  for share;
  if not found or (p_action = 'restore' and r <> 'admin') then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into oldrow
  from public.transactions
  where household_id = p_household and id = p_transaction
  for update;
  if not found then
    raise exception 'Transaction missing' using errcode = '22023';
  end if;

  if exists (select 1 from public.payment_allocations where household_id = p_household and transaction_id = p_transaction)
    or exists (select 1 from public.debt_settlements where household_id = p_household and transaction_id = p_transaction)
  then
    raise exception 'Transaction is not a linked shopping or service invoice' using errcode = '22023';
  end if;

  select * into ms
  from public.maintenance_services
  where household_id = p_household and transaction_id = p_transaction
  for update;

  select * into sl
  from public.shopping_lists
  where household_id = p_household and transaction_id = p_transaction
  for update;

  if (ms.id is null and sl.id is null) or (ms.id is not null and sl.id is not null) then
    raise exception 'Linked shopping or service record required' using errcode = '22023';
  end if;

  if ms.id is not null then
    link_type := 'maintenance_service';
    link_id := ms.id;
  else
    link_type := 'shopping_list';
    link_id := sl.id;
  end if;

  select coalesce(jsonb_object_agg(funding_source_id::text, amount_sen), '{}'::jsonb)
  into funds_json
  from public.contributions
  where household_id = p_household and transaction_id = p_transaction;

  if p_action = 'soft_delete' then
    if oldrow.deleted_at is not null then
      return p_transaction;
    end if;
    update public.transactions
    set deleted_at = now(), deleted_by = a, revision = revision + 1
    where household_id = p_household and id = p_transaction
    returning * into newrow;
  else
    if oldrow.deleted_at is null then
      return p_transaction;
    end if;
    if oldrow.deleted_at <= now() - interval '14 days' then
      raise exception 'Restore expired' using errcode = '22023';
    end if;
    if oldrow.kind <> 'expense'
      or (
        select coalesce(sum(amount_sen), 0)
        from public.contributions
        where household_id = p_household and transaction_id = p_transaction
      ) <> oldrow.amount_sen
    then
      raise exception 'Invalid funding' using errcode = '22023';
    end if;

    if link_type = 'maintenance_service' then
      if ms.transaction_id is distinct from p_transaction
        or ms.invoice_total_sen <= 0
        or ms.invoice_total_sen <> oldrow.amount_sen
        or exists (
          select 1
          from public.maintenance_services m2
          join public.transactions t2
            on t2.household_id = m2.household_id and t2.id = m2.transaction_id
          where m2.household_id = p_household
            and m2.id = ms.id
            and t2.id <> p_transaction
            and t2.deleted_at is null
        )
      then
        raise exception 'Linked service invoice invalid for restore' using errcode = '22023';
      end if;
    else
      if sl.transaction_id is distinct from p_transaction
        or exists (
          select 1
          from public.shopping_items i
          where i.household_id = p_household
            and i.list_id = sl.id
            and (not i.checked or i.actual_sen is null)
        )
        or (
          select coalesce(sum(i.actual_sen), 0)
          from public.shopping_items i
          where i.household_id = p_household and i.list_id = sl.id
        ) <> oldrow.amount_sen
        or exists (
          select 1
          from public.shopping_lists s2
          join public.transactions t2
            on t2.household_id = s2.household_id and t2.id = s2.transaction_id
          where s2.household_id = p_household
            and s2.id = sl.id
            and t2.id <> p_transaction
            and t2.deleted_at is null
        )
      then
        raise exception 'Linked shopping list invalid for restore' using errcode = '22023';
      end if;
    end if;

    update public.transactions
    set deleted_at = null, deleted_by = null, revision = revision + 1
    where household_id = p_household and id = p_transaction
    returning * into newrow;
  end if;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (
    p_household,
    a,
    'transaction',
    p_transaction,
    p_action,
    to_jsonb(oldrow) || jsonb_build_object('funding', funds_json, 'link_type', link_type, 'link_id', link_id),
    to_jsonb(newrow) || jsonb_build_object('funding', funds_json, 'link_type', link_type, 'link_id', link_id)
  );

  return p_transaction;
end $$;

revoke all on function zaimu_private.manage_uat_linked_transaction(uuid, uuid, text) from public, anon, authenticated;
grant execute on function zaimu_private.manage_uat_linked_transaction(uuid, uuid, text) to authenticated;

create function public.manage_uat_linked_transaction(
  p_household uuid,
  p_transaction uuid,
  p_action text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.manage_uat_linked_transaction(p_household, p_transaction, p_action);
$$;

revoke all on function public.manage_uat_linked_transaction(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.manage_uat_linked_transaction(uuid, uuid, text) to authenticated;

-- 3. BR-011 Internal Transfers & Savings RPC (excluded from expense/income and contribution double-counting)
create function zaimu_private.record_uat_transfer(
  p_household uuid,
  p_request uuid,
  p_kind text,
  p_date date,
  p_amount_sen bigint,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  nm text;
  oldrow public.transactions%rowtype;
  newrow public.transactions%rowtype;
  cat uuid;
begin
  if a is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  nm := trim(p_description);
  if p_household is null
    or p_request is null
    or p_kind is null
    or p_kind not in ('transfer', 'savings')
    or p_date is null
    or p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date
    or p_amount_sen is null
    or p_amount_sen not between 1 and 1000000000
    or nm is null
    or length(nm) not between 1 and 240
  then
    raise exception 'Invalid transfer' using errcode = '22023';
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
  from public.transactions
  where household_id = p_household and request_id = p_request
  for update;
  if found then
    if oldrow.deleted_at is null
      and oldrow.recorded_by = a
      and oldrow.paid_by is null
      and oldrow.kind = p_kind
      and oldrow.occurred_on = p_date
      and oldrow.amount_sen = p_amount_sen
      and oldrow.description = nm
      and not exists (
        select 1 from public.contributions c
        where c.household_id = p_household and c.transaction_id = oldrow.id
      )
    then
      return oldrow.id;
    end if;
    raise exception 'Request reused' using errcode = '23505';
  end if;

  select id into cat
  from public.categories
  where household_id = p_household and name = 'UAT only' and archived_at is null;

  insert into public.transactions(
    household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id
  )
  values (
    p_household, cat, a, null, p_kind, p_amount_sen, p_date, nm, p_request
  )
  returning * into newrow;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, after_data)
  values (p_household, a, 'transaction', newrow.id, 'create', to_jsonb(newrow));

  return newrow.id;
end $$;

revoke all on function zaimu_private.record_uat_transfer(uuid, uuid, text, date, bigint, text) from public, anon, authenticated;
grant execute on function zaimu_private.record_uat_transfer(uuid, uuid, text, date, bigint, text) to authenticated;

create function public.record_uat_transfer(
  p_household uuid,
  p_request uuid,
  p_kind text,
  p_date date,
  p_amount_sen bigint,
  p_description text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.record_uat_transfer(p_household, p_request, p_kind, p_date, p_amount_sen, p_description);
$$;

revoke all on function public.record_uat_transfer(uuid, uuid, text, date, bigint, text) from public, anon, authenticated;
grant execute on function public.record_uat_transfer(uuid, uuid, text, date, bigint, text) to authenticated;

-- 4. BR-008 Manual Debt Statement Reconciliation
create table public.debt_statement_reconciliations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  debt_id uuid not null,
  statement_on date not null,
  statement_balance_sen bigint not null check (statement_balance_sen >= 0 and statement_balance_sen <= 1000000000000),
  system_balance_sen bigint not null check (system_balance_sen >= 0 and system_balance_sen <= 1000000000000),
  difference_sen bigint generated always as (statement_balance_sen - system_balance_sen) stored,
  note text check (note is null or length(trim(note)) <= 240),
  reconciled_by uuid not null,
  created_at timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, debt_id) references public.debt_accounts(household_id, id),
  foreign key (household_id, reconciled_by) references public.household_members(household_id, user_id)
);

create index debt_statement_reconciliations_debt_idx
  on public.debt_statement_reconciliations (household_id, debt_id, statement_on desc, created_at desc);
create index debt_statement_reconciliations_actor_idx
  on public.debt_statement_reconciliations (household_id, reconciled_by);

alter table public.debt_statement_reconciliations enable row level security;
revoke all on public.debt_statement_reconciliations from public, anon, authenticated;
grant select on public.debt_statement_reconciliations to authenticated;

create policy debt_statement_reconciliations_read
  on public.debt_statement_reconciliations
  for select
  to authenticated
  using (
    household_id in (
      select household_id
      from public.household_members
      where user_id = (select auth.uid()) and active
    )
  );

create function zaimu_private.reconcile_uat_debt_statement(
  p_household uuid,
  p_debt uuid,
  p_statement_on date,
  p_statement_balance_sen bigint,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  d public.debt_accounts%rowtype;
  sys_bal bigint;
  v_note text;
  rec public.debt_statement_reconciliations%rowtype;
begin
  if a is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  v_note := nullif(trim(coalesce(p_note, '')), '');
  if p_household is null
    or p_debt is null
    or p_statement_on is null
    or p_statement_on > (now() at time zone 'Asia/Kuala_Lumpur')::date
    or p_statement_balance_sen is null
    or p_statement_balance_sen < 0
    or p_statement_balance_sen > 1000000000000
    or (v_note is not null and length(v_note) > 240)
  then
    raise exception 'Invalid debt statement reconciliation' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into d
  from public.debt_accounts
  where household_id = p_household and id = p_debt
  for update;
  if not found or p_statement_on < d.opening_on then
    raise exception 'Debt unavailable or statement date before opening' using errcode = '22023';
  end if;

  select remaining_principal_sen::bigint into sys_bal
  from public.debt_balances
  where household_id = p_household and id = p_debt;
  if sys_bal is null or sys_bal < 0 then
    raise exception 'Invalid debt balance' using errcode = '22023';
  end if;

  insert into public.debt_statement_reconciliations(
    household_id,
    debt_id,
    statement_on,
    statement_balance_sen,
    system_balance_sen,
    note,
    reconciled_by
  )
  values (
    p_household,
    d.id,
    p_statement_on,
    p_statement_balance_sen,
    sys_bal,
    v_note,
    a
  )
  returning * into rec;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, after_data)
  values (p_household, a, 'debt_statement_reconciliation', rec.id, 'create', to_jsonb(rec));

  return jsonb_build_object(
    'id', rec.id,
    'debt_id', rec.debt_id,
    'statement_on', rec.statement_on,
    'statement_balance_sen', rec.statement_balance_sen,
    'system_balance_sen', rec.system_balance_sen,
    'difference_sen', rec.difference_sen,
    'note', rec.note,
    'reconciled_by', rec.reconciled_by,
    'created_at', rec.created_at
  );
end $$;

revoke all on function zaimu_private.reconcile_uat_debt_statement(uuid, uuid, date, bigint, text) from public, anon, authenticated;
grant execute on function zaimu_private.reconcile_uat_debt_statement(uuid, uuid, date, bigint, text) to authenticated;

create function public.reconcile_uat_debt_statement(
  p_household uuid,
  p_debt uuid,
  p_statement_on date,
  p_statement_balance_sen bigint,
  p_note text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.reconcile_uat_debt_statement(p_household, p_debt, p_statement_on, p_statement_balance_sen, p_note);
$$;

revoke all on function public.reconcile_uat_debt_statement(uuid, uuid, date, bigint, text) from public, anon, authenticated;
grant execute on function public.reconcile_uat_debt_statement(uuid, uuid, date, bigint, text) to authenticated;
