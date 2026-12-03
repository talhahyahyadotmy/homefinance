begin;
do $test$
declare
  h uuid;
  s uuid;
  h_empty uuid;
  s_empty uuid;
  a uuid := '00000000-0000-4000-8000-000000000601';
  b uuid := '00000000-0000-4000-8000-000000000602';
  o uuid := '00000000-0000-4000-8000-000000000603';
  cat uuid;
  c_id uuid := gen_random_uuid();
  asset_id uuid := gen_random_uuid();
  debt_id uuid := gen_random_uuid();
  arch_id uuid;
  ret_id uuid;
  d date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  sha1 text := repeat('a', 64);
  sha2 text := repeat('b', 64);
  summary jsonb;
  denied boolean;
  bad_param boolean;
  conflict boolean;
  flag_val boolean;
  note_val text;
  outsider_count integer;
begin
  insert into public.households(name) values ('Rollback W6 opening fixture') returning id into h;
  insert into public.households(name) values ('Rollback W6 empty parent fixture') returning id into h_empty;
  insert into public.households(name, uat_parent_id) values ('Rollback W6 empty sandbox', h_empty) returning id into s_empty;

  insert into auth.users(id, email, aud, role) values
    (a, 'w6-a@example.invalid', 'authenticated', 'authenticated'),
    (b, 'w6-b@example.invalid', 'authenticated', 'authenticated'),
    (o, 'w6-o@example.invalid', 'authenticated', 'authenticated');

  insert into public.household_members(household_id, user_id, role) values
    (h, a, 'admin'),
    (h, b, 'member'),
    (h_empty, a, 'admin'),
    (s_empty, a, 'admin');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', a::text, true);

  -- Empty sandbox must have ready_for_opening_review = false when zero records exist.
  summary := public.uat_opening_readiness_summary(s_empty);
  if summary->>'version' <> '1'
     or summary->>'target_fresh_start' <> '2027-01-01'
     or (summary->'counts'->>'active_commitments')::int <> 0
     or (summary->'counts'->>'assets')::int <> 0
     or (summary->'counts'->>'opening_debts')::int <> 0
     or (summary->'counts'->>'total_incomplete')::int <> 0
     or (summary->'counts'->>'legacy_archives')::int <> 0
     or (summary->>'ready_for_opening_review')::boolean <> false then
    raise exception 'Empty sandbox summary mismatch: %', summary;
  end if;

  select public.open_uat_household(h) into s;
  execute 'reset role';

  select id into strict cat from public.categories where household_id = s and name = 'UAT only';

  insert into public.commitments(id, household_id, category_id, name, frequency, amount_mode, expected_amount_sen, due_day, starts_on, auto_debit, priority)
  values (c_id, s, cat, 'Opening Commitment Fixture', 'monthly', 'fixed', 45000, 5, d, false, 2);

  insert into public.assets(id, household_id, name, asset_type, odometer_km, created_by)
  values (asset_id, s, 'Opening Car Fixture', 'car', 42000, a);

  insert into public.debt_accounts(id, household_id, name, direction, opening_principal_sen, opening_on, created_by)
  values (debt_id, s, 'Opening Loan Fixture', 'payable', 1500000, d, a);

  -- 1. Active non-admin member b can view summary and flag/clear completeness on commitment, asset, debt (BR-039, BR-031).
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', b::text, true);

  summary := public.uat_opening_readiness_summary(s);
  if (summary->'counts'->>'active_commitments')::int <> 3
     or (summary->'counts'->>'assets')::int <> 1
     or (summary->'counts'->>'opening_debts')::int <> 1
     or (summary->'counts'->>'total_incomplete')::int <> 0
     or (summary->>'ready_for_opening_review')::boolean <> true then
    raise exception 'Initial populated summary mismatch: %', summary;
  end if;

  -- Note is required when flagging incomplete.
  bad_param := false;
  begin
    perform public.uat_set_record_completeness(s, 'commitment', c_id, true, null);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Incomplete commitment without note allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_set_record_completeness(s, 'asset', asset_id, true, '   ');
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Incomplete asset with whitespace note allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_set_record_completeness(s, 'debt', debt_id, true, repeat('x', 241));
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Overlong incomplete note (>240) allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_set_record_completeness(s, 'transaction', c_id, true, 'Bad entity type');
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Unsupported entity type allowed'; end if;

  -- Flag commitment, asset, and debt as incomplete.
  ret_id := public.uat_set_record_completeness(s, 'commitment', c_id, true, '  Verify exact monthly bill amount  ');
  if ret_id <> c_id then raise exception 'Unexpected return id for commitment completeness'; end if;

  select incomplete_migration, incomplete_note into flag_val, note_val
  from public.commitments where household_id = s and id = c_id;
  if not flag_val or note_val <> 'Verify exact monthly bill amount' then
    raise exception 'Commitment completeness flag/note mismatch';
  end if;

  ret_id := public.uat_set_record_completeness(s, 'asset', asset_id, true, 'Need road tax expiry date');
  if ret_id <> asset_id then raise exception 'Unexpected return id for asset completeness'; end if;

  ret_id := public.uat_set_record_completeness(s, 'debt', debt_id, true, 'Confirm 1 Jan 2027 opening principal');
  if ret_id <> debt_id then raise exception 'Unexpected return id for debt completeness'; end if;

  -- Audit logs must capture before/after for all three updates.
  if (select count(*) from public.audit_logs
      where household_id = s
        and actor_id = b
        and action = 'update'
        and before_data is not null
        and after_data is not null
        and (
          (entity_type = 'commitment' and entity_id = c_id)
          or (entity_type = 'asset' and entity_id = asset_id)
          or (entity_type = 'debt_account' and entity_id = debt_id)
        )) <> 3 then
    raise exception 'Expected 3 before/after audit log entries for completeness flagging';
  end if;

  -- Readiness summary transitions to ready_for_opening_review = false with total_incomplete = 3.
  summary := public.uat_opening_readiness_summary(s);
  if (summary->'counts'->>'incomplete_commitments')::int <> 1
     or (summary->'counts'->>'incomplete_assets')::int <> 1
     or (summary->'counts'->>'incomplete_debts')::int <> 1
     or (summary->'counts'->>'total_incomplete')::int <> 3
     or (summary->>'ready_for_opening_review')::boolean <> false then
    raise exception 'Flagged summary mismatch: %', summary;
  end if;

  -- Clearing incomplete flags clears incomplete_note to NULL even if p_note is supplied.
  perform public.uat_set_record_completeness(s, 'commitment', c_id, false, 'Ignored on clear');
  perform public.uat_set_record_completeness(s, 'asset', asset_id, false, null);
  perform public.uat_set_record_completeness(s, 'debt', debt_id, false, 'Also ignored');

  select incomplete_migration, incomplete_note into flag_val, note_val
  from public.commitments where household_id = s and id = c_id;
  if flag_val or note_val is not null then
    raise exception 'Cleared commitment retained flag or note';
  end if;

  select incomplete_migration, incomplete_note into flag_val, note_val
  from public.assets where household_id = s and id = asset_id;
  if flag_val or note_val is not null then
    raise exception 'Cleared asset retained flag or note';
  end if;

  select incomplete_migration, incomplete_note into flag_val, note_val
  from public.debt_accounts where household_id = s and id = debt_id;
  if flag_val or note_val is not null then
    raise exception 'Cleared debt retained flag or note';
  end if;

  summary := public.uat_opening_readiness_summary(s);
  if (summary->'counts'->>'total_incomplete')::int <> 0
     or (summary->>'ready_for_opening_review')::boolean <> true then
    raise exception 'Cleared summary mismatch: %', summary;
  end if;

  -- 2. Legacy archive registration (BR-043): non-admin member b denied (42501), direct table writes/deletes revoked.
  denied := false;
  begin
    perform public.uat_register_legacy_archive(
      s, 'Pre-2027 Spreadsheet', '2024-2026', 'xlsx', sha1, 120, 'Google Drive / Archive / 2024-2026', 'Member attempt'
    );
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Non-admin member allowed to register legacy archive'; end if;

  denied := false;
  begin
    insert into public.legacy_archives(household_id, label, period_covered, source_format, checksum_sha256, storage_location, archived_by)
    values (s, 'Direct Insert', '2025', 'csv', sha2, 'Local', b);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Direct insert into legacy_archives allowed'; end if;

  -- Switch to admin a.
  perform set_config('request.jwt.claim.sub', a::text, true);

  -- Invalid SHA-256 (uppercase, short, non-hex) and invalid format / negative count rejected (22023).
  bad_param := false;
  begin
    perform public.uat_register_legacy_archive(s, 'Bad Upper', '2025', 'csv', repeat('A', 64), 10, 'Drive/Archive', null);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Uppercase SHA-256 allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_register_legacy_archive(s, 'Bad Short', '2025', 'csv', 'abc123', 10, 'Drive/Archive', null);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Short SHA-256 allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_register_legacy_archive(s, 'Bad Format', '2025', 'docx', sha1, 10, 'Drive/Archive', null);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Invalid source_format allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_register_legacy_archive(s, 'Bad Count', '2025', 'csv', sha1, -1, 'Drive/Archive', null);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Negative record_count allowed'; end if;

  -- Valid Admin registration succeeds and logs audit entry.
  arch_id := public.uat_register_legacy_archive(
    s,
    '  Legacy Ledger 2022-2026  ',
    '2022-01 to 2026-12',
    'zip',
    sha1,
    1450,
    'Dedicated Backup Drive / Legacy / 2022-2026.zip.enc',
    'Encrypted offline bundle before fresh start'
  );
  if arch_id is null then raise exception 'Legacy archive registration returned null'; end if;

  if not exists (
    select 1 from public.legacy_archives
    where id = arch_id and household_id = s and label = 'Legacy Ledger 2022-2026' and checksum_sha256 = sha1 and archived_by = a
  ) then
    raise exception 'Registered legacy archive row missing';
  end if;

  if not exists (
    select 1 from public.audit_logs
    where household_id = s and actor_id = a and entity_type = 'legacy_archive' and entity_id = arch_id and action = 'create'
      and after_data is not null
  ) then
    raise exception 'Missing legacy archive create audit log';
  end if;

  -- Duplicate SHA-256 checksum in same household raises unique_violation (23505).
  conflict := false;
  begin
    perform public.uat_register_legacy_archive(
      s, 'Duplicate Bundle', '2022-2026', 'zip', sha1, 1450, 'Dedicated Backup Drive / Legacy / dup.zip.enc', null
    );
  exception when unique_violation then conflict := true; end;
  if not conflict then raise exception 'Duplicate legacy archive SHA-256 allowed'; end if;

  -- Direct update and delete on legacy_archives remain denied even for admin (append-only, no purge).
  denied := false;
  begin
    update public.legacy_archives set label = 'Tampered' where id = arch_id;
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Direct update on legacy_archives allowed'; end if;

  denied := false;
  begin
    delete from public.legacy_archives where id = arch_id;
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Direct delete on legacy_archives allowed'; end if;

  summary := public.uat_opening_readiness_summary(s);
  if (summary->'counts'->>'legacy_archives')::int <> 1 then
    raise exception 'Expected legacy_archives count 1, got %', summary;
  end if;

  -- Non-admin member b can read registered legacy archive via RLS.
  perform set_config('request.jwt.claim.sub', b::text, true);
  if (select count(*) from public.legacy_archives where household_id = s) <> 1 then
    raise exception 'Active household member could not read legacy_archives';
  end if;

  -- 3. Parent (non-UAT) household denied (42501) for all 3 RPCs even for admin a.
  perform set_config('request.jwt.claim.sub', a::text, true);

  denied := false;
  begin
    perform public.uat_set_record_completeness(h, 'commitment', c_id, true, 'Parent attempt');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household completeness update allowed'; end if;

  denied := false;
  begin
    perform public.uat_register_legacy_archive(h, 'Parent Archive', '2025', 'csv', sha2, 5, 'Drive', null);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household legacy archive registration allowed'; end if;

  denied := false;
  begin
    perform public.uat_opening_readiness_summary(h);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household opening readiness summary allowed'; end if;

  -- 4. Outsider o denied (42501) for all 3 RPCs and sees 0 rows in legacy_archives.
  perform set_config('request.jwt.claim.sub', o::text, true);

  denied := false;
  begin
    perform public.uat_set_record_completeness(s, 'commitment', c_id, true, 'Outsider attempt');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider completeness update allowed'; end if;

  denied := false;
  begin
    perform public.uat_register_legacy_archive(s, 'Outsider Archive', '2025', 'csv', sha2, 5, 'Drive', null);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider legacy archive registration allowed'; end if;

  denied := false;
  begin
    perform public.uat_opening_readiness_summary(s);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider opening readiness summary allowed'; end if;

  select count(*) into outsider_count from public.legacy_archives where household_id = s;
  if outsider_count <> 0 then
    raise exception 'Outsider read % rows from legacy_archives', outsider_count;
  end if;

  execute 'reset role';

  -- 5. Anon must have zero execute or table privileges.
  if has_function_privilege('anon', 'public.uat_set_record_completeness(uuid,text,uuid,boolean,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.uat_register_legacy_archive(uuid,text,text,text,text,integer,text,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.uat_opening_readiness_summary(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'zaimu_private.uat_set_record_completeness(uuid,text,uuid,boolean,text)', 'EXECUTE')
     or has_function_privilege('anon', 'zaimu_private.uat_register_legacy_archive(uuid,text,text,text,text,integer,text,text)', 'EXECUTE')
     or has_table_privilege('anon', 'public.legacy_archives', 'SELECT')
     or has_table_privilege('authenticated', 'public.legacy_archives', 'INSERT')
     or has_table_privilege('authenticated', 'public.legacy_archives', 'UPDATE')
     or has_table_privilege('authenticated', 'public.legacy_archives', 'DELETE') then
    raise exception 'Unexpected anon or write privilege granted';
  end if;
end $test$;
rollback;
select 'PASS W6 opening data verification, incomplete record flagging (BR-039) and legacy archive (BR-043)' result;
