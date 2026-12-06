-- V2.9: Allow household members to edit existing debt account metadata
-- (name, monthly installment, due_day, lender, debt_category, owner_scope/owner_user_id)
-- without altering opening_principal_sen or settled payment history.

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
  v_scope text := coalesce(nullif(trim(coalesce(p_owner_scope, '')), ''), 'joint');
  v_owner_uid uuid := case when v_scope = 'member' then p_owner_user_id else null end;
begin
  if a is null or p_household is null or p_debt is null then
    raise exception 'Invalid request' using errcode = '22023';
  end if;

  if v_name is not null and length(v_name) > 120 then
    raise exception 'Invalid debt name' using errcode = '22023';
  end if;
  if p_monthly_installment_sen is not null and (p_monthly_installment_sen < 0 or p_monthly_installment_sen > 1000000000000) then
    raise exception 'Invalid monthly installment' using errcode = '22023';
  end if;
  if p_due_day is not null and (p_due_day < 1 or p_due_day > 31) then
    raise exception 'Invalid due day' using errcode = '22023';
  end if;
  if v_lender is not null and length(v_lender) > 120 then
    raise exception 'Invalid lender' using errcode = '22023';
  end if;
  if v_cat is not null and v_cat not in ('home', 'vehicle', 'education', 'credit_card', 'personal', 'other') then
    raise exception 'Invalid debt category' using errcode = '22023';
  end if;
  if v_scope not in ('joint', 'member') or (v_scope = 'member' and v_owner_uid is null) then
    raise exception 'Invalid debt owner' using errcode = '22023';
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
    perform 1 from public.household_members
    where household_id = p_household and user_id = v_owner_uid and active;
    if not found then
      raise exception 'Invalid debt owner' using errcode = '22023';
    end if;
  end if;

  select * into oldrow
  from public.debt_accounts
  where household_id = p_household and id = p_debt
  for update;
  if not found then
    raise exception 'Debt not found' using errcode = '22023';
  end if;

  update public.debt_accounts
  set name = coalesce(v_name, name),
      monthly_installment_sen = p_monthly_installment_sen,
      due_day = p_due_day,
      lender = v_lender,
      debt_category = v_cat,
      owner_scope = v_scope,
      owner_user_id = v_owner_uid
  where household_id = p_household and id = p_debt
  returning * into newrow;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (p_household, a, 'debt_account', p_debt, 'update', to_jsonb(oldrow), to_jsonb(newrow));

  return p_debt;
end $$;

revoke all on function zaimu_private.update_uat_debt_meta(uuid, uuid, text, bigint, integer, text, text, text, uuid) from public, anon, authenticated;
grant execute on function zaimu_private.update_uat_debt_meta(uuid, uuid, text, bigint, integer, text, text, text, uuid) to authenticated;

create or replace function public.update_uat_debt_meta(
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
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.update_uat_debt_meta(
    p_household, p_debt, p_name, p_monthly_installment_sen, p_due_day, p_lender, p_debt_category, p_owner_scope, p_owner_user_id
  );
$$;

revoke all on function public.update_uat_debt_meta(uuid, uuid, text, bigint, integer, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.update_uat_debt_meta(uuid, uuid, text, bigint, integer, text, text, text, uuid) to authenticated;
