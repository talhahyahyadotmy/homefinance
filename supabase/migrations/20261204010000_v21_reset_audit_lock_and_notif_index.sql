-- V2.1: Preserve audit_logs/backup_runs/legacy_archives on dummy reset (BR-033/BR-040/BR-043),
-- add permanent Admin Go-Live lock for dummy reset, and add notifications composite index.

alter table public.households
  add column if not exists dummy_reset_locked boolean not null default false,
  add column if not exists dummy_reset_locked_at timestamptz;

create index if not exists idx_notifications_household_recipient
  on public.notifications (household_id, recipient_id, created_at desc);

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
  v_locked boolean := false;
  v_deleted_tx integer := 0;
  v_deleted_bills integer := 0;
begin
  if v_uid is null then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select h.dummy_reset_locked
    into v_locked
  from public.households h
  join public.household_members m on m.household_id = h.id
  where h.id = p_household
    and h.is_uat = true
    and m.user_id = v_uid
    and m.active = true
    and m.role = 'admin';

  if not found then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if v_locked then
    raise exception 'Dummy reset has been permanently locked for real data' using errcode = '42501';
  end if;

  if coalesce(trim(p_confirm), '') <> 'RESET' then
    raise exception 'Explicit confirmation required' using errcode = '22023';
  end if;

  select count(*)::int into v_deleted_tx from public.transactions where household_id = p_household;
  select count(*)::int into v_deleted_bills from public.commitment_instances where household_id = p_household;

  -- Remove dummy financial & operational records cleanly in FK-safe order.
  -- Preserve audit_logs (BR-033), backup_runs (BR-040), and legacy_archives (BR-043).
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

  -- Preserve household, members, profiles, push_subscriptions, funding_sources, digest settings & family categories
  perform public.uat_ensure_family_categories(p_household);

  -- Record the reset action itself in audit_logs (BR-033)
  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, after_data)
  values (
    p_household,
    v_uid,
    'households',
    p_household,
    'purge',
    jsonb_build_object(
      'event', 'admin_reset_dummy_data',
      'deleted_transactions', v_deleted_tx,
      'deleted_bills', v_deleted_bills
    )
  );

  return jsonb_build_object(
    'ok', true,
    'deleted_transactions', v_deleted_tx,
    'deleted_bills', v_deleted_bills
  );
end $$;

revoke all on function public.admin_reset_sandbox_data(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_reset_sandbox_data(uuid, text) to authenticated;

-- Admin-only permanent lock: once real family data begins, Admin can permanently disable dummy reset.
create or replace function public.admin_lock_dummy_reset(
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

  if coalesce(trim(p_confirm), '') <> 'KUNCI' then
    raise exception 'Explicit confirmation required' using errcode = '22023';
  end if;

  update public.households
  set dummy_reset_locked = true,
      dummy_reset_locked_at = coalesce(dummy_reset_locked_at, now())
  where id = p_household;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, after_data)
  values (
    p_household,
    v_uid,
    'households',
    p_household,
    'update',
    jsonb_build_object('event', 'admin_lock_dummy_reset', 'dummy_reset_locked', true)
  );

  return jsonb_build_object('ok', true, 'locked', true);
end $$;

revoke all on function public.admin_lock_dummy_reset(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_lock_dummy_reset(uuid, text) to authenticated;
