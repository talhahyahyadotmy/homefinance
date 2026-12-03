-- W5: Backup snapshot v2 (18 tables + non-secret metadata + retention policy),
-- backup_runs ledger with 80% storage alert generated column, and Admin-only
-- sandbox backup run recording RPC. Direct client table writes remain closed.

create table public.backup_runs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  trigger_kind text not null check (trigger_kind in ('monthly', 'manual_pre_change', 'manual')),
  status text not null check (status in ('verified', 'failed')),
  snapshot_format text not null check (length(trim(snapshot_format)) between 1 and 80),
  artifact_sha256 text check (artifact_sha256 is null or artifact_sha256 ~ '^[0-9a-f]{64}$'),
  envelope_bytes bigint check (envelope_bytes is null or envelope_bytes > 0),
  storage_used_bytes bigint check (storage_used_bytes is null or storage_used_bytes >= 0),
  storage_quota_bytes bigint check (storage_quota_bytes is null or storage_quota_bytes > 0),
  storage_alert_80 boolean generated always as (
    storage_used_bytes is not null
    and storage_quota_bytes is not null
    and storage_used_bytes::numeric * 100 >= storage_quota_bytes::numeric * 80
  ) stored,
  preserved_previous_backup boolean not null default true,
  retention_target_months smallint not null default 12 check (retention_target_months = 12),
  notes text check (notes is null or length(notes) <= 300),
  actor_id uuid,
  created_at timestamptz not null default now(),
  foreign key (household_id, actor_id) references public.household_members(household_id, user_id),
  check (status <> 'failed' or preserved_previous_backup = true),
  check (status <> 'verified' or (artifact_sha256 is not null and envelope_bytes is not null))
);

create index backup_runs_household_created_idx
  on public.backup_runs(household_id, created_at desc);

create index backup_runs_household_actor_idx
  on public.backup_runs(household_id, actor_id)
  where actor_id is not null;

alter table public.backup_runs enable row level security;

revoke all on public.backup_runs from public, anon, authenticated;
grant select on public.backup_runs to authenticated;

create policy backup_runs_read_admin
  on public.backup_runs
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.household_members m
      where m.household_id = backup_runs.household_id
        and m.user_id = (select auth.uid())
        and m.active
        and m.role = 'admin'
    )
  );

-- Non-secret active member aggregate for v2 backup metadata only.
-- Excludes user IDs, emails, auth tokens, OAuth secrets, and initial_access.
create function zaimu_private.uat_household_member_summary(p_household uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_summary jsonb;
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

  select jsonb_build_object(
    'active_member_count', count(*)::int,
    'roles', jsonb_build_object(
      'admin', count(*) filter (where m.role = 'admin')::int,
      'member', count(*) filter (where m.role = 'member')::int
    )
  )
  into v_summary
  from public.household_members m
  where m.household_id = p_household
    and m.active;

  return coalesce(
    v_summary,
    jsonb_build_object(
      'active_member_count', 0,
      'roles', jsonb_build_object('admin', 0, 'member', 0)
    )
  );
end $$;

revoke all on function zaimu_private.uat_household_member_summary(uuid)
  from public, anon, authenticated;
grant execute on function zaimu_private.uat_household_member_summary(uuid)
  to authenticated;

-- Consistent, read-only v2 financial + reminder/digest/backup-run snapshot for sandbox Admin.
-- Excludes auth credentials, emails, invitations, OAuth secrets, payment notifications, and initial_access.
create function public.uat_backup_snapshot_v2(p_household uuid)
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
      'assets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.assets x where x.household_id = p_household),
      'maintenance_services', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.maintenance_services x where x.household_id = p_household),
      'maintenance_items', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.maintenance_items x where x.household_id = p_household),
      'shopping_lists', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.shopping_lists x where x.household_id = p_household),
      'shopping_items', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.shopping_items x where x.household_id = p_household),
      'commitment_reminders', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.commitment_reminders x where x.household_id = p_household),
      'household_digest_settings', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.household_digest_settings x where x.household_id = p_household),
      'backup_runs', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.backup_runs x where x.household_id = p_household)
    )
  )
  into v_result;

  if octet_length(v_result::text) > 15000000 then
    raise exception 'Snapshot exceeds size limit' using errcode = '22023';
  end if;

  return v_result;
end $$;

revoke all on function public.uat_backup_snapshot_v2(uuid)
  from public, anon, authenticated;
grant execute on function public.uat_backup_snapshot_v2(uuid)
  to authenticated;

-- Admin-only sandbox backup run logger. Failed runs always preserve previous backups.
create function zaimu_private.uat_record_backup_run(
  p_household uuid,
  p_trigger_kind text,
  p_status text,
  p_snapshot_format text,
  p_artifact_sha256 text default null,
  p_envelope_bytes bigint default null,
  p_storage_used_bytes bigint default null,
  p_storage_quota_bytes bigint default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_format text;
  v_sha text;
  v_notes text;
  v_run public.backup_runs%rowtype;
  v_monthly_verified_count integer;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform 1
  from public.households h
  where h.id = p_household and h.is_uat
  for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  select m.role
  into v_role
  from public.household_members m
  where m.household_id = p_household
    and m.user_id = v_actor
    and m.active
  for share;
  if not found or v_role <> 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_trigger_kind is null
     or p_trigger_kind not in ('monthly', 'manual_pre_change', 'manual') then
    raise exception 'Invalid backup trigger_kind' using errcode = '22023';
  end if;

  if p_status is null
     or p_status not in ('verified', 'failed') then
    raise exception 'Invalid backup status' using errcode = '22023';
  end if;

  v_format := nullif(trim(coalesce(p_snapshot_format, '')), '');
  if v_format is null or length(v_format) > 80 then
    raise exception 'Invalid snapshot_format' using errcode = '22023';
  end if;

  v_sha := nullif(lower(trim(coalesce(p_artifact_sha256, ''))), '');
  if v_sha is not null and v_sha !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid artifact_sha256' using errcode = '22023';
  end if;

  if p_envelope_bytes is not null and p_envelope_bytes <= 0 then
    raise exception 'Invalid envelope_bytes' using errcode = '22023';
  end if;

  if p_status = 'verified' and (v_sha is null or p_envelope_bytes is null) then
    raise exception 'Verified backup requires artifact_sha256 and positive envelope_bytes' using errcode = '22023';
  end if;

  if p_storage_used_bytes is not null and p_storage_used_bytes < 0 then
    raise exception 'Invalid storage_used_bytes' using errcode = '22023';
  end if;

  if p_storage_quota_bytes is not null and p_storage_quota_bytes <= 0 then
    raise exception 'Invalid storage_quota_bytes' using errcode = '22023';
  end if;

  v_notes := nullif(trim(coalesce(p_notes, '')), '');
  if v_notes is not null and length(v_notes) > 300 then
    raise exception 'Backup notes exceed 300 characters' using errcode = '22023';
  end if;

  insert into public.backup_runs(
    household_id,
    trigger_kind,
    status,
    snapshot_format,
    artifact_sha256,
    envelope_bytes,
    storage_used_bytes,
    storage_quota_bytes,
    preserved_previous_backup,
    retention_target_months,
    notes,
    actor_id
  )
  values (
    p_household,
    p_trigger_kind,
    p_status,
    v_format,
    v_sha,
    p_envelope_bytes,
    p_storage_used_bytes,
    p_storage_quota_bytes,
    true,
    12,
    v_notes,
    v_actor
  )
  returning * into v_run;

  insert into public.audit_logs(
    household_id,
    actor_id,
    entity_type,
    entity_id,
    action,
    after_data
  )
  values (
    p_household,
    v_actor,
    'backup_run',
    v_run.id,
    'create',
    to_jsonb(v_run)
  );

  select count(*)::int
  into v_monthly_verified_count
  from public.backup_runs r
  where r.household_id = p_household
    and r.trigger_kind = 'monthly'
    and r.status = 'verified';

  return to_jsonb(v_run) || jsonb_build_object(
    'storage_alert_80', v_run.storage_alert_80,
    'monthly_verified_count', v_monthly_verified_count
  );
end $$;

revoke all on function zaimu_private.uat_record_backup_run(
  uuid, text, text, text, text, bigint, bigint, bigint, text
) from public, anon, authenticated;
grant execute on function zaimu_private.uat_record_backup_run(
  uuid, text, text, text, text, bigint, bigint, bigint, text
) to authenticated;

create function public.uat_record_backup_run(
  p_household uuid,
  p_trigger_kind text,
  p_status text,
  p_snapshot_format text,
  p_artifact_sha256 text default null,
  p_envelope_bytes bigint default null,
  p_storage_used_bytes bigint default null,
  p_storage_quota_bytes bigint default null,
  p_notes text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.uat_record_backup_run(
    p_household,
    p_trigger_kind,
    p_status,
    p_snapshot_format,
    p_artifact_sha256,
    p_envelope_bytes,
    p_storage_used_bytes,
    p_storage_quota_bytes,
    p_notes
  );
$$;

revoke all on function public.uat_record_backup_run(
  uuid, text, text, text, text, bigint, bigint, bigint, text
) from public, anon, authenticated;
grant execute on function public.uat_record_backup_run(
  uuid, text, text, text, text, bigint, bigint, bigint, text
) to authenticated;
