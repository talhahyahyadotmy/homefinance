-- B08: Admin-only 1-click Reset Dummy Data RPC (preserves members, push subscriptions, categories, funding sources, and digest settings)

create or replace function public.admin_reset_sandbox_data(
  p_household uuid,
  p_confirm text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted_tx integer := 0;
  v_deleted_bills integer := 0;
begin
  if v_uid is null
     or not exists (
       select 1
       from public.households h
       join public.household_members m on m.household_id = h.id
       where h.id = p_household
         and h.is_uat = true
         and m.user_id = v_uid
         and m.active = true
         and m.role = 'admin'
     ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if coalesce(trim(p_confirm), '') <> 'RESET' then
    raise exception 'Explicit confirmation required' using errcode = '22023';
  end if;

  select count(*)::int into v_deleted_tx from public.transactions where household_id = p_household;
  select count(*)::int into v_deleted_bills from public.commitment_instances where household_id = p_household;

  -- Remove all dummy financial & activity records cleanly in FK-safe order
  delete from public.notifications where household_id = p_household;
  delete from public.commitment_reminders where household_id = p_household;
  delete from public.payment_allocations where household_id = p_household;
  delete from public.contributions where household_id = p_household;
  delete from public.debt_settlements where household_id = p_household;
  delete from public.debt_statement_reconciliations where household_id = p_household;
  delete from public.debt_accounts where household_id = p_household;
  delete from public.maintenance_items where household_id = p_household;
  delete from public.maintenance_services where household_id = p_household;
  delete from public.assets where household_id = p_household;
  delete from public.shopping_items where household_id = p_household;
  delete from public.shopping_lists where household_id = p_household;
  delete from public.commitment_instances where household_id = p_household;
  delete from public.commitments where household_id = p_household;
  delete from public.transactions where household_id = p_household;
  delete from public.backup_runs where household_id = p_household;
  delete from public.legacy_archives where household_id = p_household;
  delete from public.audit_logs where household_id = p_household;

  -- Preserve household, members, profiles, push_subscriptions, funding_sources, digest settings & family categories
  perform public.uat_ensure_family_categories(p_household);

  return jsonb_build_object(
    'ok', true,
    'deleted_transactions', v_deleted_tx,
    'deleted_bills', v_deleted_bills
  );
end $$;

revoke all on function public.admin_reset_sandbox_data(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_reset_sandbox_data(uuid, text) to authenticated;
