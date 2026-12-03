-- Rollback verification test for W5 Backup v2, backup_runs ledger, 80% storage alert,
-- preserve-on-failure invariant, and strict Admin-only/non-secret boundaries.
begin;
do $test$
declare
  h uuid;
  s uuid;
  a uuid := '00000000-0000-4000-8000-000000000401';
  b uuid := '00000000-0000-4000-8000-000000000402';
  o uuid := '00000000-0000-4000-8000-000000000403';
  c_id uuid;
  snap jsonb;
  run79 jsonb;
  run80 jsonb;
  run_fail jsonb;
  expected_tables text[] := array[
    'categories',
    'commitments',
    'commitment_instances',
    'funding_sources',
    'transactions',
    'payment_allocations',
    'contributions',
    'audit_logs',
    'debt_accounts',
    'debt_settlements',
    'assets',
    'maintenance_services',
    'maintenance_items',
    'shopping_lists',
    'shopping_items',
    'commitment_reminders',
    'household_digest_settings',
    'backup_runs'
  ];
  secret_tables text[] := array[
    'initial_access',
    'household_invitations',
    'payment_notifications',
    'profiles',
    'household_members',
    'users',
    'identities'
  ];
  sha_a text := repeat('a', 64);
  sha_b text := repeat('b', 64);
  t text;
  cnt integer;
  denied boolean;
  bad_param boolean;
begin
  insert into public.households(name) values ('Rollback W5 Backup Fixture') returning id into h;
  insert into auth.users(id, email, aud, role) values
    (a, 'w5-admin@example.invalid', 'authenticated', 'authenticated'),
    (b, 'w5-member@example.invalid', 'authenticated', 'authenticated'),
    (o, 'w5-outsider@example.invalid', 'authenticated', 'authenticated');
  insert into public.household_members(household_id, user_id, role) values
    (h, a, 'admin'),
    (h, b, 'member');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', a::text, true);
  select public.open_uat_household(h) into s;

  -- Seed reminder and digest settings so v2 tables contain active rows.
  select id into strict c_id from public.commitments where household_id = s order by id limit 1;
  perform public.set_uat_commitment_reminders(s, c_id, array[3, 0]::smallint[]);
  perform public.set_uat_digest_settings(s, true, 20::smallint, 0::smallint);

  -- 1. Record verified monthly backup run at 79% storage -> storage_alert_80 = false.
  run79 := public.uat_record_backup_run(
    s,
    'monthly',
    'verified',
    'zaimu-uat-financial-snapshot-v2',
    sha_a,
    4096,
    790,
    1000,
    'Synthetic monthly verified run at 79%'
  );
  if run79->>'status' <> 'verified'
     or (run79->>'storage_alert_80')::boolean is distinct from false
     or (run79->>'preserved_previous_backup')::boolean is distinct from true
     or (run79->>'retention_target_months')::int <> 12
     or (run79->>'monthly_verified_count')::int <> 1 then
    raise exception 'Unexpected 79%% backup run result: %', run79;
  end if;

  if not exists (
    select 1
    from public.audit_logs
    where household_id = s
      and actor_id = a
      and entity_type = 'backup_run'
      and entity_id = (run79->>'id')::uuid
      and action = 'create'
  ) then
    raise exception 'Missing audit log for verified backup run';
  end if;

  -- 2. Record verified monthly backup run at 80% storage -> storage_alert_80 = true.
  run80 := public.uat_record_backup_run(
    s,
    'monthly',
    'verified',
    'zaimu-uat-financial-snapshot-v2',
    sha_b,
    8192,
    800,
    1000,
    'Synthetic monthly verified run at 80%'
  );
  if run80->>'status' <> 'verified'
     or (run80->>'storage_alert_80')::boolean is distinct from true
     or (run80->>'preserved_previous_backup')::boolean is distinct from true
     or (run80->>'monthly_verified_count')::int <> 2 then
    raise exception 'Unexpected 80%% backup run result: %', run80;
  end if;

  -- 3. Record failed run -> preserved_previous_backup = true and prior verified runs intact.
  run_fail := public.uat_record_backup_run(
    s,
    'monthly',
    'failed',
    'zaimu-uat-financial-snapshot-v2',
    null,
    null,
    800,
    1000,
    'Simulated upload error; prior backups preserved'
  );
  if run_fail->>'status' <> 'failed'
     or (run_fail->>'preserved_previous_backup')::boolean is distinct from true
     or (run_fail->>'storage_alert_80')::boolean is distinct from true
     or (run_fail->>'monthly_verified_count')::int <> 2 then
    raise exception 'Unexpected failed backup run result: %', run_fail;
  end if;

  select count(*) into cnt from public.backup_runs where household_id = s;
  if cnt <> 3 then
    raise exception 'Expected 3 backup_runs visible to Admin, got %', cnt;
  end if;

  -- 4. Admin uat_backup_snapshot_v2 returns full v2 envelope, policy, non-secret metadata, and all 18 tables.
  snap := public.uat_backup_snapshot_v2(s);
  if snap->>'format' is distinct from 'zaimu-uat-financial-snapshot-v2'
     or snap->>'currency' is distinct from 'MYR'
     or (snap->>'household_id')::uuid is distinct from s then
    raise exception 'Invalid v2 snapshot header: %', snap;
  end if;

  if (snap->'retention_policy'->>'monthly_copies')::int <> 12
     or (snap->'retention_policy'->>'manual_before_major_changes')::boolean is distinct from true
     or (snap->'retention_policy'->>'preserve_on_failure')::boolean is distinct from true
     or (snap->'retention_policy'->>'storage_alert_percent')::int <> 80
     or (snap->'retention_policy'->>'permanent_purge_requires_approval')::boolean is distinct from true
     or (snap->'retention_policy'->>'target_rpo_hours')::int <> 24
     or (snap->'retention_policy'->>'target_rto_hours')::int <> 4 then
    raise exception 'Invalid retention_policy in v2 snapshot: %', snap->'retention_policy';
  end if;

  if snap->'metadata'->>'timezone' is distinct from 'Asia/Kuala_Lumpur'
     or snap->'metadata'->>'currency' is distinct from 'MYR'
     or (snap->'metadata'->>'active_member_count')::int <> 2
     or (snap->'metadata'->'role_summary'->>'admin')::int <> 1
     or (snap->'metadata'->'role_summary'->>'member')::int <> 1 then
    raise exception 'Invalid metadata in v2 snapshot: %', snap->'metadata';
  end if;

  -- Ensure all 18 expected tables are arrays and no secret/extra tables exist.
  foreach t in array expected_tables loop
    if jsonb_typeof(snap->'tables'->t) is distinct from 'array' then
      raise exception 'Missing v2 snapshot table: %', t;
    end if;
  end loop;

  foreach t in array secret_tables loop
    if snap->'tables' ? t then
      raise exception 'Forbidden secret table included in v2 snapshot: %', t;
    end if;
  end loop;

  if (select count(*) from jsonb_object_keys(snap->'tables')) <> cardinality(expected_tables) then
    raise exception 'Unexpected table count in v2 snapshot';
  end if;

  if jsonb_array_length(snap->'tables'->'commitment_reminders') < 2
     or jsonb_array_length(snap->'tables'->'household_digest_settings') <> 1
     or jsonb_array_length(snap->'tables'->'backup_runs') <> 3 then
    raise exception 'Expected v2 tables to contain seeded rows';
  end if;

  if snap::text like '%w5-admin@example.invalid%'
     or snap::text like '%w5-member@example.invalid%'
     or snap->'metadata' ? 'email'
     or snap->'metadata' ? 'initial_access' then
    raise exception 'Secret or PII leaked into v2 snapshot';
  end if;

  -- 5. Invalid parameters must fail with 22023.
  bad_param := false;
  begin
    perform public.uat_record_backup_run(s, 'monthly', 'verified', 'zaimu-uat-financial-snapshot-v2', null, 100, 10, 100, null);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Verified run without sha256 was allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_record_backup_run(s, 'monthly', 'verified', 'zaimu-uat-financial-snapshot-v2', 'not-a-sha', 100, 10, 100, null);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Verified run with invalid sha256 was allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_record_backup_run(s, 'monthly', 'verified', 'zaimu-uat-financial-snapshot-v2', sha_a, 0, 10, 100, null);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Verified run with zero bytes was allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_record_backup_run(s, 'monthly', 'failed', 'zaimu-uat-financial-snapshot-v2', null, null, 10, 0, null);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Zero storage quota was allowed'; end if;

  -- Direct client insert into public.backup_runs must be denied.
  denied := false;
  begin
    insert into public.backup_runs(household_id, trigger_kind, status, snapshot_format, artifact_sha256, envelope_bytes)
    values (s, 'manual', 'verified', 'zaimu-uat-financial-snapshot-v2', sha_a, 100);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Direct insert into backup_runs was allowed'; end if;

  -- 6. Parent (non-UAT) household denied for Admin (42501).
  denied := false;
  begin
    perform public.uat_backup_snapshot_v2(h);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household snapshot_v2 was allowed'; end if;

  denied := false;
  begin
    perform public.uat_record_backup_run(h, 'manual', 'failed', 'zaimu-uat-financial-snapshot-v2', null, null, null, null, null);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household record_backup_run was allowed'; end if;

  -- 7. Non-admin Member denied snapshot_v2, record_backup_run, and backup_runs RLS read.
  perform set_config('request.jwt.claim.sub', b::text, true);

  denied := false;
  begin
    perform public.uat_backup_snapshot_v2(s);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Non-admin member snapshot_v2 was allowed'; end if;

  denied := false;
  begin
    perform public.uat_record_backup_run(s, 'manual', 'failed', 'zaimu-uat-financial-snapshot-v2', null, null, null, null, null);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Non-admin member record_backup_run was allowed'; end if;

  select count(*) into cnt from public.backup_runs where household_id = s;
  if cnt <> 0 then
    raise exception 'Non-admin member saw % backup_runs rows via RLS', cnt;
  end if;

  -- 8. Outsider denied snapshot_v2, record_backup_run, and backup_runs RLS read.
  perform set_config('request.jwt.claim.sub', o::text, true);

  denied := false;
  begin
    perform public.uat_backup_snapshot_v2(s);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider snapshot_v2 was allowed'; end if;

  denied := false;
  begin
    perform public.uat_record_backup_run(s, 'manual', 'failed', 'zaimu-uat-financial-snapshot-v2', null, null, null, null, null);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider record_backup_run was allowed'; end if;

  select count(*) into cnt from public.backup_runs where household_id = s;
  if cnt <> 0 then
    raise exception 'Outsider saw % backup_runs rows via RLS', cnt;
  end if;

  execute 'reset role';

  -- 9. Anon must have zero execute/table privileges.
  if has_function_privilege('anon', 'public.uat_backup_snapshot_v2(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.uat_record_backup_run(uuid,text,text,text,text,bigint,bigint,bigint,text)', 'EXECUTE')
     or has_function_privilege('anon', 'zaimu_private.uat_record_backup_run(uuid,text,text,text,text,bigint,bigint,bigint,text)', 'EXECUTE')
     or has_function_privilege('anon', 'zaimu_private.uat_household_member_summary(uuid)', 'EXECUTE')
     or has_table_privilege('anon', 'public.backup_runs', 'SELECT')
     or has_table_privilege('anon', 'public.backup_runs', 'INSERT')
     or has_table_privilege('authenticated', 'public.backup_runs', 'INSERT')
     or has_table_privilege('authenticated', 'public.backup_runs', 'UPDATE')
     or has_table_privilege('authenticated', 'public.backup_runs', 'DELETE') then
    raise exception 'Unexpected privilege granted on W5 backup objects';
  end if;
end $test$;
rollback;
select 'PASS W5 backup v2 snapshot, 80% storage alert, preserve-on-failure, and Admin-only RBAC' result;
