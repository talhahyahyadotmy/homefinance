-- V2.13: Revolving PayLater / Credit Card Integration with Expenses & Shopping Checkout
-- 1) Adds 'paylater' debt category & allows RM 0.00 opening balance for 'credit_card' / 'paylater'.
-- 2) Adds nullable `transactions.credit_debt_id` referencing `public.debt_accounts(id)` so expenses paid via
--    TikTok PayLater / RYT Credit / SPayLater / Credit Card automatically increase that card's remaining balance
--    WITHOUT deducting personal/joint cash (external funding source) and WITHOUT double-counting when repaid.
-- 3) Soft-deleting a credit-funded expense automatically reduces the card's remaining balance; restoring re-adds it.
-- 4) Adds audited RPC `public.uat_link_transaction_credit_debt(p_household, p_transaction, p_debt_id)` used by both
--    Perbelanjaan and Shopping Checkout.

alter table public.debt_accounts
  drop constraint if exists debt_accounts_debt_category_check;

alter table public.debt_accounts
  add constraint debt_accounts_debt_category_check
  check (
    debt_category is null
    or debt_category in ('home', 'vehicle', 'education', 'credit_card', 'paylater', 'personal', 'other')
  );

alter table public.debt_accounts
  drop constraint if exists debt_accounts_opening_principal_sen_check;

alter table public.debt_accounts
  add constraint debt_accounts_opening_principal_sen_check
  check (opening_principal_sen between 0 and 1000000000000);

alter table public.transactions
  add column if not exists credit_debt_id uuid references public.debt_accounts(id) on delete set null;

create index if not exists transactions_credit_debt_idx
  on public.transactions (household_id, credit_debt_id)
  where credit_debt_id is not null and deleted_at is null;

-- Update debt_balances to include revolving credit/PayLater usage from active (non-deleted) expenses
create or replace view public.debt_balances with (security_invoker = true) as
select
  d.id,
  d.household_id,
  d.name,
  d.direction,
  d.opening_on,
  d.opening_principal_sen,
  coalesce(s.principal_sen, 0) as settled_principal_sen,
  d.opening_principal_sen + coalesce(u.used_sen, 0) - coalesce(s.principal_sen, 0) as remaining_principal_sen,
  coalesce(s.interest_sen, 0) as interest_sen,
  d.monthly_installment_sen,
  d.owner_scope,
  d.owner_user_id,
  d.debt_category,
  d.lender,
  d.due_day,
  d.created_by,
  coalesce(u.used_sen, 0) as used_credit_sen
from public.debt_accounts d
left join lateral (
  select sum(x.principal_sen) as principal_sen, sum(x.interest_sen) as interest_sen
  from public.debt_settlements x
  join public.transactions t
    on t.household_id = x.household_id
   and t.id = x.transaction_id
   and t.deleted_at is null
  where x.household_id = d.household_id
    and x.debt_id = d.id
) s on true
left join lateral (
  select sum(t.amount_sen) as used_sen
  from public.transactions t
  where t.household_id = d.household_id
    and t.credit_debt_id = d.id
    and t.deleted_at is null
) u on true;

revoke all on public.debt_balances from public, anon, authenticated;
grant select on public.debt_balances to authenticated;

-- Update create_uat_debt to accept 'paylater' and allow RM 0.00 opening balance for 'credit_card'/'paylater'
create or replace function zaimu_private.create_uat_debt(
  p_household uuid,
  p_request uuid,
  p_name text,
  p_direction text,
  p_principal bigint,
  p_opening date,
  p_monthly_installment_sen bigint default null,
  p_owner_scope text default 'joint',
  p_owner_user_id uuid default null,
  p_debt_category text default null,
  p_lender text default null,
  p_due_day integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  d public.debt_accounts%rowtype;
  v_owner_scope text := coalesce(nullif(trim(p_owner_scope), ''), 'joint');
  v_owner_uid uuid;
  v_category text := nullif(trim(coalesce(p_debt_category, '')), '');
  v_lender text := nullif(trim(coalesce(p_lender, '')), '');
  v_is_revolving boolean := v_category in ('credit_card', 'paylater');
begin
  if a is null
    or p_request is null
    or p_name is null
    or length(trim(p_name)) not between 1 and 120
    or p_direction is null
    or p_direction not in ('payable', 'receivable')
    or p_principal is null
    or (v_is_revolving and p_principal not between 0 and 1000000000000)
    or (not v_is_revolving and p_principal not between 1 and 1000000000000)
    or p_opening is null
    or p_opening > (now() at time zone 'Asia/Kuala_Lumpur')::date
  then
    raise exception 'Invalid opening debt' using errcode = '22023';
  end if;

  if p_monthly_installment_sen is not null
    and p_monthly_installment_sen not between 0 and 1000000000000
  then
    raise exception 'Invalid monthly installment' using errcode = '22023';
  end if;

  if v_owner_scope not in ('joint', 'member') then
    raise exception 'Invalid owner scope' using errcode = '22023';
  end if;

  if v_owner_scope = 'member' then
    v_owner_uid := coalesce(p_owner_user_id, a);
  else
    v_owner_uid := null;
  end if;

  if v_category is not null
    and v_category not in ('home', 'vehicle', 'education', 'credit_card', 'paylater', 'personal', 'other')
  then
    raise exception 'Invalid debt category' using errcode = '22023';
  end if;

  if v_lender is not null and length(v_lender) > 120 then
    raise exception 'Invalid lender name' using errcode = '22023';
  end if;

  if p_due_day is not null and p_due_day not between 1 and 31 then
    raise exception 'Invalid due day' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if v_owner_uid is not null then
    perform 1 from public.household_members where household_id = p_household and user_id = v_owner_uid and active for share;
    if not found then
      raise exception 'Owner member not found' using errcode = '22023';
    end if;
  end if;

  select * into d from public.debt_accounts where household_id = p_household and id = p_request;
  if found then
    if d.name = trim(p_name)
      and d.direction = p_direction
      and d.opening_principal_sen = p_principal
      and d.opening_on = p_opening
      and d.monthly_installment_sen is not distinct from p_monthly_installment_sen
      and d.owner_scope = v_owner_scope
      and d.owner_user_id is not distinct from v_owner_uid
      and d.debt_category is not distinct from v_category
      and d.lender is not distinct from v_lender
      and d.due_day is not distinct from p_due_day
      and d.created_by = a
    then
      return d.id;
    end if;
    raise exception 'Request reused' using errcode = '23505';
  end if;

  insert into public.debt_accounts (
    id, household_id, name, direction, opening_principal_sen, opening_on, created_by,
    monthly_installment_sen, owner_scope, owner_user_id, debt_category, lender, due_day
  )
  values (
    p_request, p_household, trim(p_name), p_direction, p_principal, p_opening, a,
    p_monthly_installment_sen, v_owner_scope, v_owner_uid, v_category, v_lender, p_due_day
  )
  returning * into d;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, after_data)
  values (p_household, a, 'debt_account', d.id, 'create', to_jsonb(d));

  return d.id;
end $$;

-- Update update_uat_debt_meta to also allow 'paylater'
create or replace function zaimu_private.update_uat_debt_meta(
  p_household uuid,
  p_debt uuid,
  p_name text default null,
  p_monthly_installment_sen bigint default null,
  p_due_day integer default null,
  p_lender text default null,
  p_debt_category text default null,
  p_owner_scope text default 'joint',
  p_owner_user_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  oldrow public.debt_accounts%rowtype;
  newrow public.debt_accounts%rowtype;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_lender text := nullif(trim(coalesce(p_lender, '')), '');
  v_cat text := nullif(trim(coalesce(p_debt_category, '')), '');
  v_scope text := coalesce(nullif(trim(p_owner_scope), ''), 'joint');
  v_owner_uid uuid;
begin
  if a is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_household is null
    or p_debt is null
    or (v_name is not null and length(v_name) > 120)
    or (p_monthly_installment_sen is not null and p_monthly_installment_sen not between 0 and 1000000000000)
    or (p_due_day is not null and p_due_day not between 1 and 31)
    or (v_lender is not null and length(v_lender) > 120)
    or (v_cat is not null and v_cat not in ('home', 'vehicle', 'education', 'credit_card', 'paylater', 'personal', 'other'))
    or v_scope not in ('joint', 'member')
  then
    raise exception 'Invalid debt metadata' using errcode = '22023';
  end if;

  if v_scope = 'member' then
    v_owner_uid := coalesce(p_owner_user_id, a);
  else
    v_owner_uid := null;
  end if;

  perform 1 from public.households where id = p_household and is_uat for share;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if v_owner_uid is not null then
    perform 1 from public.household_members where household_id = p_household and user_id = v_owner_uid and active for share;
    if not found then
      raise exception 'Owner member not found' using errcode = '22023';
    end if;
  end if;

  select * into oldrow
  from public.debt_accounts
  where household_id = p_household and id = p_debt
  for update;
  if not found then
    raise exception 'Debt account not found' using errcode = '22023';
  end if;

  update public.debt_accounts
  set
    name = coalesce(v_name, oldrow.name),
    monthly_installment_sen = p_monthly_installment_sen,
    due_day = p_due_day,
    lender = v_lender,
    debt_category = v_cat,
    owner_scope = v_scope,
    owner_user_id = v_owner_uid
  where household_id = p_household and id = p_debt
  returning * into newrow;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (p_household, a, 'debt_account', p_debt, 'update', to_jsonb(oldrow), to_jsonb(newrow));

  return newrow.id;
end $$;

-- Link an expense transaction to a revolving PayLater / Credit Card debt account
-- (switches its funding contribution to external so cash is NOT deducted until debt repayment).
create or replace function zaimu_private.uat_link_transaction_credit_debt(
  p_household uuid,
  p_transaction uuid,
  p_debt_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  tx public.transactions%rowtype;
  d public.debt_accounts%rowtype;
  ext_src uuid;
begin
  if a is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_household is null or p_transaction is null or p_debt_id is null then
    raise exception 'Invalid credit link request' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for share;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into d
  from public.debt_accounts
  where household_id = p_household
    and id = p_debt_id
    and direction = 'payable'
    and debt_category in ('credit_card', 'paylater')
  for share;
  if not found then
    raise exception 'PayLater or credit card account not found' using errcode = '22023';
  end if;

  select * into tx
  from public.transactions
  where household_id = p_household
    and id = p_transaction
    and kind = 'expense'
    and deleted_at is null
  for update;
  if not found then
    raise exception 'Expense transaction not found' using errcode = '22023';
  end if;

  select id into ext_src
  from public.funding_sources
  where household_id = p_household
    and owner_kind = 'external'
    and archived_at is null
  order by id
  limit 1;

  if ext_src is null then
    insert into public.funding_sources (household_id, name, owner_kind, owner_user_id)
    values (p_household, 'Dana Luar / Kredit', 'external', null)
    returning id into ext_src;
  end if;

  delete from public.contributions
  where household_id = p_household and transaction_id = tx.id;

  insert into public.contributions (household_id, transaction_id, funding_source_id, amount_sen)
  values (p_household, tx.id, ext_src, tx.amount_sen);

  update public.transactions
  set credit_debt_id = d.id
  where household_id = p_household and id = tx.id;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, after_data)
  values (
    p_household,
    a,
    'transaction',
    tx.id,
    'update',
    jsonb_build_object('credit_debt_id', d.id, 'credit_debt_name', d.name, 'amount_sen', tx.amount_sen)
  );

  return true;
end $$;

revoke all on function zaimu_private.uat_link_transaction_credit_debt(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.uat_link_transaction_credit_debt(
  p_household uuid,
  p_transaction uuid,
  p_debt_id uuid
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select zaimu_private.uat_link_transaction_credit_debt(p_household, p_transaction, p_debt_id);
$$;

revoke all on function public.uat_link_transaction_credit_debt(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.uat_link_transaction_credit_debt(uuid, uuid, uuid) to authenticated;
