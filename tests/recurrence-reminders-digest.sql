begin;
do $test$
declare
  h uuid;
  s uuid;
  a uuid := '00000000-0000-4000-8000-000000000201';
  b uuid := '00000000-0000-4000-8000-000000000202';
  o uuid := '00000000-0000-4000-8000-000000000203';
  cat uuid;
  c_rem uuid := gen_random_uuid();
  c_due uuid := gen_random_uuid();
  c_arr uuid := gen_random_uuid();
  c_fut uuid := gen_random_uuid();
  d date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  m date := date_trunc('month', d)::date;
  next_m date := (m + interval '1 month')::date;
  cnt integer;
  cnt2 integer;
  cfg jsonb;
  prev jsonb;
  denied boolean;
  bad_param boolean;
begin
  insert into public.households(name) values ('Rollback W1-A recurrence fixture') returning id into h;
  insert into auth.users(id, email, aud, role) values
    (a, 'w1a-a@example.invalid', 'authenticated', 'authenticated'),
    (b, 'w1a-b@example.invalid', 'authenticated', 'authenticated'),
    (o, 'w1a-o@example.invalid', 'authenticated', 'authenticated');
  insert into public.household_members(household_id, user_id, role) values
    (h, a, 'admin'),
    (h, b, 'member');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', a::text, true);
  select public.open_uat_household(h) into s;
  execute 'reset role';

  select id into strict cat from public.categories where household_id = s and name = 'UAT only';

  -- Fixture commitments and instances covering arrears, due today, reminder match (+3d), and non-matching (+10d).
  insert into public.commitments(id, household_id, category_id, name, frequency, amount_mode, expected_amount_sen, due_day, starts_on, auto_debit, priority) values
    (c_arr, s, cat, 'Arrears fixture', 'monthly', 'fixed', 15000, extract(day from (d - 2))::smallint, (d - 2), false, 1),
    (c_due, s, cat, 'Due today fixture', 'monthly', 'fixed', 12000, extract(day from d)::smallint, d, true, 2),
    (c_rem, s, cat, 'Reminder fixture', 'monthly', 'variable', 8000, extract(day from (d + 3))::smallint, (d + 3), false, 2),
    (c_fut, s, cat, 'Future non-matching fixture', 'monthly', 'fixed', 5000, extract(day from (d + 10))::smallint, (d + 10), false, 3);

  insert into public.commitment_instances(household_id, commitment_id, period_start, due_on, amount_sen, is_estimate, expected_debit) values
    (s, c_arr, date_trunc('month', d - 2)::date, d - 2, 15000, false, false),
    (s, c_due, date_trunc('month', d)::date, d, 12000, false, true),
    (s, c_rem, date_trunc('month', d + 3)::date, d + 3, 8000, true, false),
    (s, c_fut, date_trunc('month', d + 10)::date, d + 10, 5000, false, false);

  -- 1. Custom reminders: active non-admin member can create/replace (BR-004, BR-031).
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', b::text, true);

  cnt := public.set_uat_commitment_reminders(s, c_rem, array[7, 3, 0]::smallint[]);
  if cnt <> 3 then
    raise exception 'Expected 3 reminders created, got %', cnt;
  end if;
  if (select array_agg(days_before order by days_before) from public.commitment_reminders where household_id = s and commitment_id = c_rem and enabled)
     is distinct from array[0, 3, 7]::smallint[] then
    raise exception 'Created reminder offsets mismatch';
  end if;
  if not exists (
    select 1 from public.audit_logs
    where household_id = s and actor_id = b and entity_type = 'commitment_reminders' and entity_id = c_rem and action = 'create'
  ) then
    raise exception 'Missing reminder create audit log';
  end if;

  cnt := public.set_uat_commitment_reminders(s, c_rem, array[3, 1]::smallint[]);
  if cnt <> 2 then
    raise exception 'Expected 2 reminders after replace, got %', cnt;
  end if;
  if (select array_agg(days_before order by days_before) from public.commitment_reminders where household_id = s and commitment_id = c_rem and enabled)
     is distinct from array[1, 3]::smallint[] then
    raise exception 'Replaced reminder offsets mismatch';
  end if;
  if not exists (
    select 1 from public.audit_logs
    where household_id = s and actor_id = b and entity_type = 'commitment_reminders' and entity_id = c_rem and action = 'update'
      and before_data is not null and after_data is not null
  ) then
    raise exception 'Missing reminder update audit log';
  end if;

  -- Non-matching reminder on c_fut (days_before = 5 while due_on = d + 10).
  cnt := public.set_uat_commitment_reminders(s, c_fut, array[5]::smallint[]);
  if cnt <> 1 then
    raise exception 'Expected 1 reminder on future fixture';
  end if;

  -- Invalid days_before (< 0, > 90, null), duplicates, and >5 offsets must fail with 22023.
  bad_param := false;
  begin
    perform public.set_uat_commitment_reminders(s, c_rem, array[-1]::smallint[]);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Negative days_before allowed'; end if;

  bad_param := false;
  begin
    perform public.set_uat_commitment_reminders(s, c_rem, array[91]::smallint[]);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Over-90 days_before allowed'; end if;

  bad_param := false;
  begin
    perform public.set_uat_commitment_reminders(s, c_rem, array[3, 3]::smallint[]);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Duplicate days_before allowed'; end if;

  bad_param := false;
  begin
    perform public.set_uat_commitment_reminders(s, c_rem, array[0, 1, 2, 3, 4, 5]::smallint[]);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'More than 5 reminders allowed'; end if;

  -- Clearing reminders with empty array works and returns 0.
  cnt := public.set_uat_commitment_reminders(s, c_arr, '{}'::smallint[]);
  if cnt <> 0 then raise exception 'Clearing reminders failed'; end if;

  -- Direct client table writes must be revoked.
  denied := false;
  begin
    insert into public.commitment_reminders(household_id, commitment_id, days_before) values (s, c_due, 2);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Direct insert into commitment_reminders allowed'; end if;

  -- 2. Digest settings: default 20:00 MYT, non-admin denied (42501), admin succeeds + audited.
  prev := public.uat_daily_digest_preview(s);
  if prev->'schedule'->>'enabled' <> 'true'
     or (prev->'schedule'->>'hour')::int <> 20
     or (prev->'schedule'->>'minute')::int <> 0
     or prev->'schedule'->>'timezone' <> 'Asia/Kuala_Lumpur' then
    raise exception 'Default digest schedule mismatch: %', prev->'schedule';
  end if;

  denied := false;
  begin
    perform public.set_uat_digest_settings(s, true, 19::smallint, 30::smallint);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Non-admin member allowed to update digest settings'; end if;

  denied := false;
  begin
    insert into public.household_digest_settings(household_id, enabled, digest_hour, digest_minute) values (s, true, 18, 0);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Direct insert into household_digest_settings allowed'; end if;

  -- Switch to admin a.
  perform set_config('request.jwt.claim.sub', a::text, true);

  bad_param := false;
  begin
    perform public.set_uat_digest_settings(s, true, 24::smallint, 0::smallint);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Invalid digest hour 24 allowed'; end if;

  bad_param := false;
  begin
    perform public.set_uat_digest_settings(s, true, 20::smallint, 10::smallint);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Invalid digest minute 10 allowed'; end if;

  cfg := public.set_uat_digest_settings(s, true, 21::smallint, 15::smallint);
  if (cfg->>'hour')::int <> 21 or (cfg->>'minute')::int <> 15 or cfg->>'timezone' <> 'Asia/Kuala_Lumpur' or cfg->>'enabled' <> 'true' then
    raise exception 'Admin digest settings update mismatch: %', cfg;
  end if;
  if not exists (
    select 1 from public.audit_logs
    where household_id = s and actor_id = a and entity_type = 'household_digest_settings' and entity_id = s and action = 'create'
  ) then
    raise exception 'Missing digest settings create audit log';
  end if;

  cfg := public.set_uat_digest_settings(s, true, 20::smallint, 0::smallint);
  if not exists (
    select 1 from public.audit_logs
    where household_id = s and actor_id = a and entity_type = 'household_digest_settings' and entity_id = s and action = 'update'
      and before_data is not null and after_data is not null
  ) then
    raise exception 'Missing digest settings update audit log';
  end if;

  -- Parent household denied for digest settings and reminders.
  denied := false;
  begin
    perform public.set_uat_digest_settings(h, true, 20::smallint, 0::smallint);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household digest settings allowed'; end if;

  -- 3. Monthly recurrence generation: idempotent, sandbox-guarded, window-checked.
  perform set_config('request.jwt.claim.sub', b::text, true);
  cnt := public.uat_generate_commitment_month(s, next_m);
  if cnt < 1 then
    raise exception 'Expected at least 1 generated instance for %, got %', next_m, cnt;
  end if;
  cnt2 := public.uat_generate_commitment_month(s, next_m);
  if cnt2 <> 0 then
    raise exception 'Expected idempotent 0 on second generation, got %', cnt2;
  end if;

  bad_param := false;
  begin
    perform public.uat_generate_commitment_month(s, (next_m + 1));
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Non-day-1 month allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_generate_commitment_month(s, (m - interval '2 months')::date);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Too-old month allowed'; end if;

  bad_param := false;
  begin
    perform public.uat_generate_commitment_month(s, (m + interval '4 months')::date);
  exception when invalid_parameter_value then bad_param := true; end;
  if not bad_param then raise exception 'Too-far future month allowed'; end if;

  denied := false;
  begin
    perform public.uat_generate_commitment_month(h, next_m);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household generation allowed'; end if;

  -- 4. Daily digest preview: matching reminder, due today, arrears counts, BR-036 privacy keys.
  prev := public.uat_daily_digest_preview(s);
  if prev->>'version' <> '1' or prev->>'as_of' <> d::text then
    raise exception 'Digest preview envelope mismatch: %', prev;
  end if;
  if (prev->>'arrears_count')::int < 1 or (prev->>'due_today_count')::int < 1 or (prev->>'reminder_match_count')::int <> 1 then
    raise exception 'Digest preview counts mismatch: %', prev;
  end if;
  if not exists (
    select 1 from jsonb_array_elements(prev->'items') x
    where x->>'title' = 'Arrears fixture' and x->>'kind' = 'arrears' and (x->>'days_until')::int = -2
  ) then
    raise exception 'Missing arrears item in digest preview';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(prev->'items') x
    where x->>'title' = 'Due today fixture' and x->>'kind' = 'due_today' and (x->>'days_until')::int = 0
  ) then
    raise exception 'Missing due_today item in digest preview';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(prev->'items') x
    where x->>'title' = 'Reminder fixture' and x->>'kind' = 'reminder' and (x->>'days_until')::int = 3
  ) then
    raise exception 'Missing reminder item in digest preview';
  end if;
  if exists (
    select 1 from jsonb_array_elements(prev->'items') x
    where x->>'title' = 'Future non-matching fixture'
  ) then
    raise exception 'Non-matching future reminder leaked into digest preview';
  end if;
  if exists (
    select 1 from jsonb_array_elements(prev->'items') x, jsonb_object_keys(x) k
    where k not in ('title', 'category', 'due_on', 'days_until', 'kind')
  ) then
    raise exception 'Sensitive or unexpected key present in digest preview items';
  end if;

  -- Parent household denied for preview.
  perform set_config('request.jwt.claim.sub', a::text, true);
  denied := false;
  begin
    perform public.uat_daily_digest_preview(h);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household digest preview allowed'; end if;

  -- Outsider denied for all 4 RPCs.
  perform set_config('request.jwt.claim.sub', o::text, true);
  denied := false;
  begin
    perform public.set_uat_commitment_reminders(s, c_rem, array[1]::smallint[]);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider reminders allowed'; end if;

  denied := false;
  begin
    perform public.set_uat_digest_settings(s, true, 20::smallint, 0::smallint);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider digest settings allowed'; end if;

  denied := false;
  begin
    perform public.uat_generate_commitment_month(s, next_m);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider generation allowed'; end if;

  denied := false;
  begin
    perform public.uat_daily_digest_preview(s);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider digest preview allowed'; end if;

  execute 'reset role';

  -- Anon must have zero execute privileges on all public RPCs and private generator.
  if has_function_privilege('anon', 'public.set_uat_commitment_reminders(uuid,uuid,smallint[])', 'EXECUTE')
     or has_function_privilege('anon', 'public.set_uat_digest_settings(uuid,boolean,smallint,smallint)', 'EXECUTE')
     or has_function_privilege('anon', 'public.uat_generate_commitment_month(uuid,date)', 'EXECUTE')
     or has_function_privilege('anon', 'public.uat_daily_digest_preview(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'zaimu_private.generate_commitment_month(uuid,date)', 'EXECUTE')
     or has_function_privilege('authenticated', 'zaimu_private.generate_commitment_month(uuid,date)', 'EXECUTE') then
    raise exception 'Unexpected function privilege granted';
  end if;
end $test$;
rollback;
select 'PASS W1-A recurrence generation, custom reminders, 8 PM MYT digest settings and privacy preview' result;
