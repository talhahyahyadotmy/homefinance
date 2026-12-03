-- W6: Opening Data Verification, Incomplete Record Flagging (BR-039),
-- and Append-Only Legacy Financial Archive (BR-043) for 1 Jan 2027 fresh start (BR-037, BR-038, BR-062).
-- All direct client writes remain closed; sandbox mutations require active UAT membership and write atomic audit_logs.

alter table public.commitments
  add column incomplete_migration boolean not null default false,
  add column incomplete_note text check (incomplete_note is null or length(trim(incomplete_note)) between 1 and 240),
  add constraint commitments_incomplete_note_consistency check (
    (not incomplete_migration and incomplete_note is null)
    or (incomplete_migration and incomplete_note is not null)
  );

alter table public.assets
  add column incomplete_migration boolean not null default false,
  add column incomplete_note text check (incomplete_note is null or length(trim(incomplete_note)) between 1 and 240),
  add constraint assets_incomplete_note_consistency check (
    (not incomplete_migration and incomplete_note is null)
    or (incomplete_migration and incomplete_note is not null)
  );

alter table public.debt_accounts
  add column incomplete_migration boolean not null default false,
  add column incomplete_note text check (incomplete_note is null or length(trim(incomplete_note)) between 1 and 240),
  add constraint debt_accounts_incomplete_note_consistency check (
    (not incomplete_migration and incomplete_note is null)
    or (incomplete_migration and incomplete_note is not null)
  );

create index commitments_incomplete_idx
  on public.commitments(household_id)
  where incomplete_migration and archived_at is null;

create index assets_incomplete_idx
  on public.assets(household_id)
  where incomplete_migration;

create index debt_accounts_incomplete_idx
  on public.debt_accounts(household_id)
  where incomplete_migration;

-- BR-043: Append-only historical financial archive registry for pre-2027 records.
-- No permanent purge or client-side mutation is permitted (D-004, D-014).
create table public.legacy_archives (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  label text not null check (length(trim(label)) between 1 and 140),
  period_covered text not null check (length(trim(period_covered)) between 1 and 80),
  source_format text not null check (source_format in ('csv','xlsx','json','zip','pdf','other')),
  checksum_sha256 text not null check (checksum_sha256 ~ '^[0-9a-f]{64}$'),
  record_count integer check (record_count is null or record_count >= 0),
  storage_location text not null check (length(trim(storage_location)) between 1 and 200),
  notes text check (notes is null or length(trim(notes)) <= 300),
  archived_by uuid not null,
  archived_at timestamptz not null default now(),
  unique (household_id, checksum_sha256),
  foreign key (household_id, archived_by) references public.household_members(household_id, user_id)
);

create index legacy_archives_household_archived_idx
  on public.legacy_archives(household_id, archived_at desc, id desc);

create index legacy_archives_archived_by_idx
  on public.legacy_archives(household_id, archived_by);

alter table public.legacy_archives enable row level security;
revoke all on public.legacy_archives from public, anon, authenticated;
grant select on public.legacy_archives to authenticated;

create policy legacy_archives_read_member
  on public.legacy_archives
  for select
  to authenticated
  using (
    household_id in (
      select household_id
      from public.household_members
      where user_id = (select auth.uid()) and active
    )
  );

-- BR-039 & BR-031: Both active household members may flag/clear incomplete opening records in UAT sandbox.
create function zaimu_private.uat_set_record_completeness(
  p_household uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_incomplete boolean,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_note text;
  v_before jsonb;
  v_after jsonb;
  v_audit_entity text;
  v_commitment public.commitments%rowtype;
  v_asset public.assets%rowtype;
  v_debt public.debt_accounts%rowtype;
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

  perform 1
  from public.household_members m
  where m.household_id = p_household and m.user_id = v_actor and m.active
  for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if p_entity_type is null
     or p_entity_type not in ('commitment', 'asset', 'debt')
     or p_entity_id is null
     or p_incomplete is null then
    raise exception 'Invalid completeness parameters' using errcode = '22023';
  end if;

  if p_incomplete then
    v_note := nullif(trim(coalesce(p_note, '')), '');
    if v_note is null or length(v_note) > 240 then
      raise exception 'Incomplete note is required (1 to 240 characters)' using errcode = '22023';
    end if;
  else
    v_note := null;
  end if;

  if p_entity_type = 'commitment' then
    select *
    into v_commitment
    from public.commitments c
    where c.household_id = p_household and c.id = p_entity_id and c.archived_at is null
    for update;
    if not found then
      raise exception 'Commitment not found' using errcode = '22023';
    end if;

    v_before := to_jsonb(v_commitment);

    update public.commitments
      set incomplete_migration = p_incomplete,
          incomplete_note = v_note
      where household_id = p_household and id = p_entity_id
      returning * into v_commitment;

    v_after := to_jsonb(v_commitment);
    v_audit_entity := 'commitment';

  elsif p_entity_type = 'asset' then
    select *
    into v_asset
    from public.assets a
    where a.household_id = p_household and a.id = p_entity_id
    for update;
    if not found then
      raise exception 'Asset not found' using errcode = '22023';
    end if;

    v_before := to_jsonb(v_asset);

    update public.assets
      set incomplete_migration = p_incomplete,
          incomplete_note = v_note
      where household_id = p_household and id = p_entity_id
      returning * into v_asset;

    v_after := to_jsonb(v_asset);
    v_audit_entity := 'asset';

  else
    select *
    into v_debt
    from public.debt_accounts d
    where d.household_id = p_household and d.id = p_entity_id
    for update;
    if not found then
      raise exception 'Debt account not found' using errcode = '22023';
    end if;

    v_before := to_jsonb(v_debt);

    update public.debt_accounts
      set incomplete_migration = p_incomplete,
          incomplete_note = v_note
      where household_id = p_household and id = p_entity_id
      returning * into v_debt;

    v_after := to_jsonb(v_debt);
    v_audit_entity := 'debt_account';
  end if;

  insert into public.audit_logs(
    household_id, actor_id, entity_type, entity_id, action, before_data, after_data
  )
  values (
    p_household, v_actor, v_audit_entity, p_entity_id, 'update', v_before, v_after
  );

  return p_entity_id;
end $$;

revoke all on function zaimu_private.uat_set_record_completeness(uuid, text, uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function zaimu_private.uat_set_record_completeness(uuid, text, uuid, boolean, text)
  to authenticated;

create function public.uat_set_record_completeness(
  p_household uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_incomplete boolean,
  p_note text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.uat_set_record_completeness(
    p_household, p_entity_type, p_entity_id, p_incomplete, p_note
  );
$$;

revoke all on function public.uat_set_record_completeness(uuid, text, uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.uat_set_record_completeness(uuid, text, uuid, boolean, text)
  to authenticated;

-- BR-043 & BR-031: Admin-only append-only legacy archive registration with SHA-256 deduplication.
create function zaimu_private.uat_register_legacy_archive(
  p_household uuid,
  p_label text,
  p_period_covered text,
  p_source_format text,
  p_checksum_sha256 text,
  p_record_count integer,
  p_storage_location text,
  p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_label text;
  v_period text;
  v_checksum text;
  v_storage text;
  v_notes text;
  v_archive public.legacy_archives%rowtype;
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
  where m.household_id = p_household and m.user_id = v_actor and m.active
  for share;
  if not found or v_role <> 'admin' then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  v_label := trim(coalesce(p_label, ''));
  v_period := trim(coalesce(p_period_covered, ''));
  v_checksum := trim(coalesce(p_checksum_sha256, ''));
  v_storage := trim(coalesce(p_storage_location, ''));
  v_notes := nullif(trim(coalesce(p_notes, '')), '');

  if length(v_label) not between 1 and 140
     or length(v_period) not between 1 and 80
     or p_source_format is null
     or p_source_format not in ('csv','xlsx','json','zip','pdf','other')
     or v_checksum !~ '^[0-9a-f]{64}$'
     or (p_record_count is not null and p_record_count < 0)
     or length(v_storage) not between 1 and 200
     or (v_notes is not null and length(v_notes) > 300) then
    raise exception 'Invalid legacy archive parameters' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.legacy_archives la
    where la.household_id = p_household and la.checksum_sha256 = v_checksum
  ) then
    raise exception 'Legacy archive checksum already registered' using errcode = '23505';
  end if;

  insert into public.legacy_archives(
    household_id,
    label,
    period_covered,
    source_format,
    checksum_sha256,
    record_count,
    storage_location,
    notes,
    archived_by
  )
  values (
    p_household,
    v_label,
    v_period,
    p_source_format,
    v_checksum,
    p_record_count,
    v_storage,
    v_notes,
    v_actor
  )
  returning * into v_archive;

  insert into public.audit_logs(
    household_id, actor_id, entity_type, entity_id, action, after_data
  )
  values (
    p_household, v_actor, 'legacy_archive', v_archive.id, 'create', to_jsonb(v_archive)
  );

  return v_archive.id;
end $$;

revoke all on function zaimu_private.uat_register_legacy_archive(uuid, text, text, text, text, integer, text, text)
  from public, anon, authenticated;
grant execute on function zaimu_private.uat_register_legacy_archive(uuid, text, text, text, text, integer, text, text)
  to authenticated;

create function public.uat_register_legacy_archive(
  p_household uuid,
  p_label text,
  p_period_covered text,
  p_source_format text,
  p_checksum_sha256 text,
  p_record_count integer,
  p_storage_location text,
  p_notes text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.uat_register_legacy_archive(
    p_household,
    p_label,
    p_period_covered,
    p_source_format,
    p_checksum_sha256,
    p_record_count,
    p_storage_location,
    p_notes
  );
$$;

revoke all on function public.uat_register_legacy_archive(uuid, text, text, text, text, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.uat_register_legacy_archive(uuid, text, text, text, text, integer, text, text)
  to authenticated;

-- BR-037, BR-038, BR-039, BR-043: Read-only opening readiness summary for active sandbox members.
create function public.uat_opening_readiness_summary(p_household uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_active_commitments integer;
  v_incomplete_commitments integer;
  v_assets integer;
  v_incomplete_assets integer;
  v_opening_debts integer;
  v_incomplete_debts integer;
  v_total_incomplete integer;
  v_legacy_archives integer;
  v_ready boolean;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.households h
    join public.household_members m on m.household_id = h.id
    where h.id = p_household and h.is_uat and m.user_id = auth.uid() and m.active
  ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select
    count(*)::integer,
    count(*) filter (where c.incomplete_migration)::integer
  into v_active_commitments, v_incomplete_commitments
  from public.commitments c
  where c.household_id = p_household and c.archived_at is null;

  select
    count(*)::integer,
    count(*) filter (where a.incomplete_migration)::integer
  into v_assets, v_incomplete_assets
  from public.assets a
  where a.household_id = p_household;

  select
    count(*)::integer,
    count(*) filter (where d.incomplete_migration)::integer
  into v_opening_debts, v_incomplete_debts
  from public.debt_accounts d
  where d.household_id = p_household;

  select count(*)::integer
  into v_legacy_archives
  from public.legacy_archives la
  where la.household_id = p_household;

  v_total_incomplete := v_incomplete_commitments + v_incomplete_assets + v_incomplete_debts;
  v_ready := (v_total_incomplete = 0) and ((v_active_commitments + v_assets + v_opening_debts) > 0);

  return jsonb_build_object(
    'version', 1,
    'target_fresh_start', '2027-01-01',
    'counts', jsonb_build_object(
      'active_commitments', v_active_commitments,
      'incomplete_commitments', v_incomplete_commitments,
      'assets', v_assets,
      'incomplete_assets', v_incomplete_assets,
      'opening_debts', v_opening_debts,
      'incomplete_debts', v_incomplete_debts,
      'total_incomplete', v_total_incomplete,
      'legacy_archives', v_legacy_archives
    ),
    'ready_for_opening_review', v_ready
  );
end $$;

revoke all on function public.uat_opening_readiness_summary(uuid)
  from public, anon, authenticated;
grant execute on function public.uat_opening_readiness_summary(uuid)
  to authenticated;
