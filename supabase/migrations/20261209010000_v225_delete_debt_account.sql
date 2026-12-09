-- V2.25: Allow active household members to safely delete a mistakenly created debt account
-- when it has no active settlements or active credit/PayLater transactions attached.

create or replace function zaimu_private.delete_uat_debt_account(
  p_household uuid,
  p_debt_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_debt public.debt_accounts%rowtype;
  v_has_active_settlement boolean;
  v_has_active_credit_tx boolean;
begin
  if v_actor is null or p_household is null or p_debt_id is null then
    raise exception 'Invalid parameters' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members
  where household_id = p_household and user_id = v_actor and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into v_debt
  from public.debt_accounts
  where household_id = p_household and id = p_debt_id
  for update;
  if not found then
    raise exception 'Debt account not found' using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.debt_settlements s
    join public.transactions t
      on t.household_id = s.household_id
     and t.id = s.transaction_id
     and t.deleted_at is null
    where s.household_id = p_household
      and s.debt_id = p_debt_id
  ) into v_has_active_settlement;

  if v_has_active_settlement then
    raise exception 'Akaun hutang ini sudah mempunyai rekod bayaran aktif' using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.transactions t
    where t.household_id = p_household
      and t.credit_debt_id = p_debt_id
      and t.deleted_at is null
  ) into v_has_active_credit_tx;

  if v_has_active_credit_tx then
    raise exception 'Akaun ini dipautkan pada perbelanjaan kredit aktif' using errcode = '22023';
  end if;

  -- Clean up any reconciliation logs or soft-deleted links before deleting account
  delete from public.debt_statement_reconciliations
  where household_id = p_household and debt_id = p_debt_id;

  delete from public.debt_settlements
  where household_id = p_household and debt_id = p_debt_id;

  update public.transactions
  set credit_debt_id = null
  where household_id = p_household
    and credit_debt_id = p_debt_id
    and deleted_at is not null;

  delete from public.debt_accounts
  where household_id = p_household and id = p_debt_id;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, before_data)
  values (
    p_household,
    v_actor,
    'debt_account',
    p_debt_id,
    'delete',
    jsonb_build_object(
      'name', v_debt.name,
      'direction', v_debt.direction,
      'opening_principal_sen', v_debt.opening_principal_sen
    )
  );

  return true;
end $$;

revoke all on function zaimu_private.delete_uat_debt_account(uuid, uuid) from public, anon, authenticated;
grant execute on function zaimu_private.delete_uat_debt_account(uuid, uuid) to authenticated;

create or replace function public.delete_uat_debt_account(
  p_household uuid,
  p_debt_id uuid
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.delete_uat_debt_account(p_household, p_debt_id);
$$;

revoke all on function public.delete_uat_debt_account(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_uat_debt_account(uuid, uuid) to authenticated;
