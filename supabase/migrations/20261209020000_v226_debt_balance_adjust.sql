-- V2.26: Allow active household members to adjust a debt account's current remaining balance
-- directly (via Edit Debt or 1-click Sync in Statement Reconciliation) while preserving all
-- historical settlement & credit transactions and writing a full audit log entry.

create or replace function zaimu_private.adjust_uat_debt_balance(
  p_household uuid,
  p_debt_id uuid,
  p_target_remaining_sen bigint,
  p_reason text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_debt public.debt_accounts%rowtype;
  v_current_remaining bigint;
  v_delta bigint;
  v_new_opening bigint;
  v_new_remaining bigint;
begin
  if v_actor is null
    or p_household is null
    or p_debt_id is null
    or p_target_remaining_sen is null
    or p_target_remaining_sen < 0
    or p_target_remaining_sen > 1000000000000
  then
    raise exception 'Invalid balance adjustment parameters' using errcode = '22023';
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

  select remaining_principal_sen into v_current_remaining
  from public.debt_balances
  where household_id = p_household and id = p_debt_id;

  v_current_remaining := coalesce(v_current_remaining, v_debt.opening_principal_sen);
  v_delta := p_target_remaining_sen - v_current_remaining;

  if v_delta = 0 then
    return v_current_remaining;
  end if;

  v_new_opening := greatest(0, v_debt.opening_principal_sen + v_delta);

  update public.debt_accounts
  set opening_principal_sen = v_new_opening
  where household_id = p_household and id = p_debt_id;

  select remaining_principal_sen into v_new_remaining
  from public.debt_balances
  where household_id = p_household and id = p_debt_id;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (
    p_household,
    v_actor,
    'debt_account',
    p_debt_id,
    'update',
    jsonb_build_object(
      'opening_principal_sen', v_debt.opening_principal_sen,
      'remaining_principal_sen', v_current_remaining
    ),
    jsonb_build_object(
      'opening_principal_sen', v_new_opening,
      'remaining_principal_sen', coalesce(v_new_remaining, p_target_remaining_sen),
      'reason', nullif(trim(coalesce(p_reason, '')), '')
    )
  );

  return coalesce(v_new_remaining, p_target_remaining_sen);
end $$;

revoke all on function zaimu_private.adjust_uat_debt_balance(uuid, uuid, bigint, text) from public, anon, authenticated;
grant execute on function zaimu_private.adjust_uat_debt_balance(uuid, uuid, bigint, text) to authenticated;

create or replace function public.adjust_uat_debt_balance(
  p_household uuid,
  p_debt_id uuid,
  p_target_remaining_sen bigint,
  p_reason text default null
)
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.adjust_uat_debt_balance(p_household, p_debt_id, p_target_remaining_sen, p_reason);
$$;

revoke all on function public.adjust_uat_debt_balance(uuid, uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.adjust_uat_debt_balance(uuid, uuid, bigint, text) to authenticated;
