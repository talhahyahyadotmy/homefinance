-- V2.26: Lightweight expense_scope ('household' | 'business') on public.transactions
-- Enables tagging business expenses (e.g. Bisnes Kakmin) separately from personal/household
-- expenses while keeping item category identity intact (e.g. Alat Elektrik + Bisnes Kakmin).

alter table public.transactions
  add column if not exists expense_scope text not null default 'household'
  check (expense_scope in ('household', 'business'));

create or replace function zaimu_private.uat_set_transaction_scope(
  p_household uuid,
  p_transaction uuid,
  p_scope text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null
    or p_household is null
    or p_transaction is null
    or p_scope not in ('household', 'business')
  then
    raise exception 'Invalid transaction scope parameters' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for share;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members
  where household_id = p_household and user_id = v_actor and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  update public.transactions
  set expense_scope = p_scope
  where household_id = p_household
    and id = p_transaction
    and deleted_at is null;

  return found;
end $$;

revoke all on function zaimu_private.uat_set_transaction_scope(uuid, uuid, text) from public, anon, authenticated;
grant execute on function zaimu_private.uat_set_transaction_scope(uuid, uuid, text) to authenticated;

create or replace function public.uat_set_transaction_scope(
  p_household uuid,
  p_transaction uuid,
  p_scope text
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.uat_set_transaction_scope(p_household, p_transaction, p_scope);
$$;

revoke all on function public.uat_set_transaction_scope(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.uat_set_transaction_scope(uuid, uuid, text) to authenticated;
