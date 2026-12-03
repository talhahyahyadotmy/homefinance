-- B05: Real Malaysian family categories helper + Backup Snapshot v2.1 (20 tables including W3 & W6)

-- 1. Seed canonical Malaysian family categories in a UAT sandbox household (idempotent)
create or replace function public.uat_ensure_family_categories(p_household uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_names text[] := array[
    'Perumahan',
    'Utiliti',
    'Pengangkutan',
    'Pendidikan & Anak',
    'Takaful & Kesihatan',
    'Barangan Dapur',
    'Servis & Aset',
    'Sumbangan Keluarga',
    'Umum & Komitmen'
  ];
  v_name text;
  v_added integer := 0;
begin
  if v_uid is null
     or not exists (
       select 1
       from public.households h
       join public.household_members m on m.household_id = h.id
       where h.id = p_household
         and h.is_uat
         and m.user_id = v_uid
         and m.active
     ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  foreach v_name in array v_names loop
    if not exists (
      select 1 from public.categories
      where household_id = p_household and name = v_name and archived_at is null
    ) then
      insert into public.categories (household_id, name) values (p_household, v_name);
      v_added := v_added + 1;
    end if;
  end loop;

  return v_added;
end $$;

revoke all on function public.uat_ensure_family_categories(uuid) from public, anon, authenticated;
grant execute on function public.uat_ensure_family_categories(uuid) to authenticated;

-- 2. Upgrade uat_backup_snapshot_v2 to include debt_statement_reconciliations (W3) and legacy_archives (W6)
create or replace function public.uat_backup_snapshot_v2(p_household uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_name text;
  v_timezone text;
  v_currency text;
  v_member_summary jsonb;
  v_result jsonb;
begin
  if auth.uid() is null
     or not exists (
       select 1
       from public.households h
       join public.household_members m on m.household_id = h.id
       where h.id = p_household
         and h.is_uat
         and m.user_id = auth.uid()
         and m.active
         and m.role = 'admin'
     ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select h.name, h.timezone, h.currency
  into strict v_name, v_timezone, v_currency
  from public.households h
  where h.id = p_household
    and h.is_uat;

  v_member_summary := zaimu_private.uat_household_member_summary(p_household);

  select jsonb_build_object(
    'format', 'zaimu-uat-financial-snapshot-v2',
    'created_at', now(),
    'currency', 'MYR',
    'household_id', p_household,
    'retention_policy', jsonb_build_object(
      'monthly_copies', 12,
      'manual_before_major_changes', true,
      'preserve_on_failure', true,
      'storage_alert_percent', 80,
      'permanent_purge_requires_approval', true,
      'target_rpo_hours', 24,
      'target_rto_hours', 4
    ),
    'metadata', jsonb_build_object(
      'household_name', v_name,
      'timezone', v_timezone,
      'currency', v_currency,
      'active_member_count', (v_member_summary->>'active_member_count')::int,
      'role_summary', v_member_summary->'roles'
    ),
    'tables', jsonb_build_object(
      'categories', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.categories x where x.household_id = p_household),
      'commitments', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.commitments x where x.household_id = p_household),
      'commitment_instances', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.commitment_instances x where x.household_id = p_household),
      'funding_sources', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.funding_sources x where x.household_id = p_household),
      'transactions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.transactions x where x.household_id = p_household),
      'payment_allocations', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.payment_allocations x where x.household_id = p_household),
      'contributions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.contributions x where x.household_id = p_household),
      'audit_logs', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.audit_logs x where x.household_id = p_household),
      'debt_accounts', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.debt_accounts x where x.household_id = p_household),
      'debt_settlements', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.debt_settlements x where x.household_id = p_household),
      'debt_statement_reconciliations', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.debt_statement_reconciliations x where x.household_id = p_household),
      'assets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.assets x where x.household_id = p_household),
      'maintenance_services', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.maintenance_services x where x.household_id = p_household),
      'maintenance_items', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.maintenance_items x where x.household_id = p_household),
      'shopping_lists', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.shopping_lists x where x.household_id = p_household),
      'shopping_items', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.shopping_items x where x.household_id = p_household),
      'commitment_reminders', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.commitment_reminders x where x.household_id = p_household),
      'household_digest_settings', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.household_digest_settings x where x.household_id = p_household),
      'backup_runs', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.backup_runs x where x.household_id = p_household),
      'legacy_archives', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.legacy_archives x where x.household_id = p_household)
    )
  )
  into v_result;

  if octet_length(v_result::text) > 15000000 then
    raise exception 'Snapshot exceeds size limit' using errcode = '22023';
  end if;

  return v_result;
end $$;

revoke all on function public.uat_backup_snapshot_v2(uuid) from public, anon, authenticated;
grant execute on function public.uat_backup_snapshot_v2(uuid) to authenticated;
