begin;
do $test$
declare
  h uuid;
  s uuid;
  a uuid := '00000000-0000-4000-8000-000000000171';
  b uuid := '00000000-0000-4000-8000-000000000172';
  o uuid := '00000000-0000-4000-8000-000000000173';
  cat uuid;
  own_fund uuid;
  joint_fund uuid;
  exp_id uuid;
  d date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  base_ts timestamptz := now() - interval '2 days';
  r1 jsonb;
  r2 jsonb;
  r_all jsonb;
  r_del1 jsonb;
  r_del2 jsonb;
  r_exp jsonb;
  row0 jsonb;
  denied boolean;
begin
  insert into public.households(name) values ('Rollback History Pagination fixture') returning id into h;
  insert into auth.users(id, email, aud, role)
  values
    (a, 'hist-a@example.invalid', 'authenticated', 'authenticated'),
    (b, 'hist-b@example.invalid', 'authenticated', 'authenticated'),
    (o, 'hist-o@example.invalid', 'authenticated', 'authenticated');
  insert into public.household_members(household_id, user_id, role)
  values
    (h, a, 'admin'),
    (h, b, 'member');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', a::text, true);
  select public.open_uat_household(h) into s;
  execute 'reset role';

  select id into strict cat from public.categories where household_id = s and name = 'UAT only';
  select id into strict joint_fund from public.funding_sources where household_id = s and owner_kind = 'joint';
  select id into strict own_fund from public.funding_sources where household_id = s and owner_kind = 'member' and owner_user_id = a;

  -- 25 active commitment_payment rows across distinct dates/timestamps
  insert into public.transactions(
    household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id, created_at
  )
  select
    s,
    cat,
    a,
    a,
    'commitment_payment',
    1000 + i,
    d - (25 - i),
    'Active payment ' || lpad(i::text, 2, '0'),
    gen_random_uuid(),
    base_ts + (i * interval '1 minute')
  from generate_series(1, 25) i;

  -- 5 active expense rows (1 with personal + joint funding split)
  insert into public.transactions(
    household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id, created_at
  )
  values (
    s, cat, a, a, 'expense', 5000, d, 'Split expense', gen_random_uuid(), base_ts + interval '2 hours'
  )
  returning id into exp_id;

  insert into public.contributions(household_id, transaction_id, funding_source_id, amount_sen)
  values
    (s, exp_id, own_fund, 1500),
    (s, exp_id, joint_fund, 3500);

  insert into public.transactions(
    household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id, created_at
  )
  select
    s, cat, a, a, 'expense', 2000 + i, d - i, 'Active expense ' || i, gen_random_uuid(), base_ts + (i * interval '1 minute')
  from generate_series(1, 4) i;

  -- 3 active income rows (paid_by null)
  insert into public.transactions(
    household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id, created_at
  )
  select
    s, cat, a, null, 'income', 10000 + i, d - i, 'Active income ' || i, gen_random_uuid(), base_ts + (i * interval '1 minute')
  from generate_series(1, 3) i;

  -- 23 deleted commitment_payment rows with distinct deleted_at ordering
  insert into public.transactions(
    household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id, created_at, deleted_at, deleted_by
  )
  select
    s,
    cat,
    a,
    a,
    'commitment_payment',
    3000 + i,
    d - (i % 5),
    'Deleted payment ' || lpad(i::text, 2, '0'),
    gen_random_uuid(),
    base_ts,
    base_ts + (i * interval '5 minutes'),
    a
  from generate_series(1, 23) i;

  -- 4 deleted expense rows
  insert into public.transactions(
    household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id, created_at, deleted_at, deleted_by
  )
  select
    s,
    cat,
    a,
    a,
    'expense',
    4000 + i,
    d,
    'Deleted expense ' || i,
    gen_random_uuid(),
    base_ts,
    base_ts + ((30 + i) * interval '5 minutes'),
    a
  from generate_series(1, 4) i;

  -- Active member can read paginated history
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', b::text, true);

  -- 1. Active commitment_payment pagination (25 rows across 20 + 5, no overlap)
  r1 := public.uat_transactions_page(s, 'active', 'commitment_payment', 0, 20);
  r2 := public.uat_transactions_page(s, 'active', 'commitment_payment', 20, 20);

  if (r1->>'version')::int <> 1
    or r1->>'scope' <> 'active'
    or r1->>'kind' <> 'commitment_payment'
    or (r1->>'offset')::int <> 0
    or (r1->>'limit')::int <> 20
    or (r1->>'total_count')::int <> 25
    or (r2->>'total_count')::int <> 25
    or jsonb_array_length(r1->'rows') <> 20
    or jsonb_array_length(r2->'rows') <> 5
  then
    raise exception 'active commitment_payment pagination counts mismatch';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(r1->'rows') x
    join jsonb_array_elements(r2->'rows') y on x->>'id' = y->>'id'
  ) then
    raise exception 'active commitment_payment page overlap';
  end if;

  -- Deterministic ordering: most recent occurred_on first (Active payment 25 first, Active payment 01 last)
  if r1->'rows'->0->>'description' <> 'Active payment 25'
    or r2->'rows'->4->>'description' <> 'Active payment 01'
  then
    raise exception 'active commitment_payment ordering mismatch';
  end if;

  -- Active rows have string amounts, null deleted_at, null restore_expires_at, boolean protected_link
  row0 := r1->'rows'->0;
  if jsonb_typeof(row0->'amount_sen') <> 'string'
    or jsonb_typeof(row0->'personal_sen') <> 'string'
    or jsonb_typeof(row0->'protected_link') <> 'boolean'
    or row0->'deleted_at' <> 'null'::jsonb
    or row0->'restore_expires_at' <> 'null'::jsonb
  then
    raise exception 'active row shape mismatch';
  end if;

  -- 2. Kind filtering: active all (33 rows) vs expense (5 rows) + personal_sen check
  r_all := public.uat_transactions_page(s, 'active', 'all', 0, 25);
  if (r_all->>'total_count')::int <> 33 or jsonb_array_length(r_all->'rows') <> 25 then
    raise exception 'active all total_count mismatch';
  end if;

  r_exp := public.uat_transactions_page(s, 'active', 'expense', 0, 25);
  if (r_exp->>'total_count')::int <> 5
    or jsonb_array_length(r_exp->'rows') <> 5
    or r_exp->'rows'->0->>'id' <> exp_id::text
    or r_exp->'rows'->0->>'amount_sen' <> '5000'
    or r_exp->'rows'->0->>'personal_sen' <> '1500'
  then
    raise exception 'active expense filter or personal_sen mismatch';
  end if;

  -- 3. Deleted commitment_payment pagination (23 rows across 20 + 3, no overlap, deleted_at desc)
  r_del1 := public.uat_transactions_page(s, 'deleted', 'commitment_payment', 0, 20);
  r_del2 := public.uat_transactions_page(s, 'deleted', 'commitment_payment', 20, 20);

  if r_del1->>'scope' <> 'deleted'
    or (r_del1->>'total_count')::int <> 23
    or (r_del2->>'total_count')::int <> 23
    or jsonb_array_length(r_del1->'rows') <> 20
    or jsonb_array_length(r_del2->'rows') <> 3
  then
    raise exception 'deleted commitment_payment pagination counts mismatch';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(r_del1->'rows') x
    join jsonb_array_elements(r_del2->'rows') y on x->>'id' = y->>'id'
  ) then
    raise exception 'deleted commitment_payment page overlap';
  end if;

  -- Deterministic deleted ordering: most recent deleted_at first (Deleted payment 23 first, Deleted payment 01 last)
  if r_del1->'rows'->0->>'description' <> 'Deleted payment 23'
    or r_del2->'rows'->2->>'description' <> 'Deleted payment 01'
  then
    raise exception 'deleted commitment_payment ordering mismatch';
  end if;

  -- restore_expires_at = deleted_at + 14 days
  row0 := r_del1->'rows'->0;
  if row0->>'deleted_at' is null
    or row0->>'restore_expires_at' is null
    or (row0->>'restore_expires_at')::timestamptz <> (row0->>'deleted_at')::timestamptz + interval '14 days'
  then
    raise exception 'restore_expires_at mismatch';
  end if;

  -- Deleted all (27 rows = 23 commitment_payment + 4 expense)
  if (public.uat_transactions_page(s, 'deleted', 'all', 0, 25)->>'total_count')::int <> 27 then
    raise exception 'deleted all total_count mismatch';
  end if;

  -- 4. Invalid parameters rejected with 22023 (invalid_parameter_value)
  denied := false;
  begin
    perform public.uat_transactions_page(s, 'all', 'all', 0, 25);
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'bad scope accepted'; end if;

  denied := false;
  begin
    perform public.uat_transactions_page(s, 'active', 'transfer', 0, 25);
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'bad kind accepted'; end if;

  denied := false;
  begin
    perform public.uat_transactions_page(s, 'active', 'all', -1, 25);
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'negative offset accepted'; end if;

  denied := false;
  begin
    perform public.uat_transactions_page(s, 'active', 'all', 0, 0);
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'zero limit accepted'; end if;

  denied := false;
  begin
    perform public.uat_transactions_page(s, 'active', 'all', 0, 101);
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'limit > 100 accepted'; end if;

  -- 5. Outsider denied with 42501 (insufficient_privilege)
  perform set_config('request.jwt.claim.sub', o::text, true);
  denied := false;
  begin
    perform public.uat_transactions_page(s, 'active', 'all', 0, 25);
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'outsider allowed'; end if;

  -- 6. Parent (non-UAT) household denied with 42501
  perform set_config('request.jwt.claim.sub', a::text, true);
  denied := false;
  begin
    perform public.uat_transactions_page(h, 'active', 'all', 0, 25);
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'parent household allowed'; end if;

  -- 7. Unauthenticated (null sub) denied with 42501
  perform set_config('request.jwt.claim.sub', '', true);
  denied := false;
  begin
    perform public.uat_transactions_page(s, 'active', 'all', 0, 25);
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'missing auth.uid allowed'; end if;

  execute 'reset role';

  -- 8. Anonymous role must not have EXECUTE privilege
  if has_function_privilege('anon', 'public.uat_transactions_page(uuid,text,text,integer,integer)', 'EXECUTE') then
    raise exception 'anonymous execute allowed';
  end if;
end $test$;
rollback;
select 'PASS history pagination, kind filter, deterministic order, parameter validation and access denial' result;
