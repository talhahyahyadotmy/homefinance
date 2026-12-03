begin;
do $test$
declare
  h uuid;
  s uuid;
  a uuid := '00000000-0000-4000-8000-000000000301';
  b uuid := '00000000-0000-4000-8000-000000000302';
  o uuid := '00000000-0000-4000-8000-000000000303';
  d date := (now() at time zone 'Asia/Kuala_Lumpur')::date;

  tx_req uuid := gen_random_uuid();
  tx_id uuid;
  tx_retry_id uuid;
  tx_row public.transactions%rowtype;

  ext_req uuid := gen_random_uuid();
  ext_tx_id uuid;
  ext_retry_id uuid;
  ext_sum bigint;
  personal_sum bigint;
  joint_sum bigint;
  total_sum bigint;
  rep jsonb;

  asset_id uuid;
  svc_id uuid;
  svc_tx_id uuid;
  list_id uuid := gen_random_uuid();
  item_id uuid := gen_random_uuid();
  shop_rev bigint;
  shop_tx_id uuid;

  xfer_req uuid := gen_random_uuid();
  sav_req uuid := gen_random_uuid();
  xfer_id uuid;
  xfer_retry_id uuid;
  sav_id uuid;

  debt_id uuid;
  recon_pos jsonb;
  recon_neg jsonb;
  recon_zero jsonb;

  denied boolean;
  bad_param boolean;
  reused boolean;
begin
  -- Setup household, users, and persistent UAT sandbox
  insert into public.households(name) values ('Rollback W3 Financial Rights & Lifecycle fixture') returning id into h;
  insert into auth.users(id, email, aud, role) values
    (a, 'w3-a@example.invalid', 'authenticated', 'authenticated'),
    (b, 'w3-b@example.invalid', 'authenticated', 'authenticated'),
    (o, 'w3-o@example.invalid', 'authenticated', 'authenticated');
  insert into public.household_members(household_id, user_id, role) values
    (h, a, 'admin'),
    (h, b, 'member');

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', a::text, true);
  select public.open_uat_household(h) into s;

  -- =========================================================================
  -- 1. BR-031 Equal Financial Rights on standalone manual transactions
  -- =========================================================================
  tx_id := public.manual_uat_transaction(
    s,
    tx_req,
    'create',
    jsonb_build_object(
      'description', 'Member A manual expense',
      'kind', 'expense',
      'date', d::text,
      'amount_sen', 10000,
      'personal_sen', 4000
    )
  );

  -- Idempotent create retry by Member A returns same id
  tx_retry_id := public.manual_uat_transaction(
    s,
    tx_req,
    'create',
    jsonb_build_object(
      'description', 'Member A manual expense',
      'kind', 'expense',
      'date', d::text,
      'amount_sen', 10000,
      'personal_sen', 4000
    )
  );
  if tx_retry_id <> tx_id then
    raise exception 'Expected idempotent create to return same transaction id';
  end if;

  -- Member B edits Member A's manual expense (BR-031 equal rights)
  perform set_config('request.jwt.claim.sub', b::text, true);
  perform public.manual_uat_transaction(
    s,
    tx_id,
    'edit',
    jsonb_build_object(
      'description', 'Edited by Member B',
      'kind', 'expense',
      'date', d::text,
      'amount_sen', 12000,
      'personal_sen', 3000,
      'external_sen', 2000,
      'revision', 0
    )
  );

  select * into strict tx_row from public.transactions where household_id = s and id = tx_id;
  if tx_row.recorded_by <> a
    or tx_row.paid_by <> a
    or tx_row.description <> 'Edited by Member B'
    or tx_row.amount_sen <> 12000
    or tx_row.revision <> 1
  then
    raise exception 'BR-031 edit did not preserve recorded_by or update fields/revision';
  end if;

  -- Audit log records actor_id = Member B with update action
  if not exists (
    select 1 from public.audit_logs
    where household_id = s
      and actor_id = b
      and entity_type = 'transaction'
      and entity_id = tx_id
      and action = 'update'
      and before_data->>'description' = 'Member A manual expense'
      and after_data->>'description' = 'Edited by Member B'
  ) then
    raise exception 'Missing BR-031 update audit log for Member B';
  end if;

  -- Stale revision (0 instead of 1) must be rejected with 22023
  bad_param := false;
  begin
    perform public.manual_uat_transaction(
      s,
      tx_id,
      'edit',
      jsonb_build_object(
        'description', 'Stale edit attempt',
        'kind', 'expense',
        'date', d::text,
        'amount_sen', 12000,
        'personal_sen', 3000,
        'revision', 0
      )
    );
  exception when invalid_parameter_value then
    bad_param := true;
  end;
  if not bad_param then
    raise exception 'Stale revision edit was unexpectedly accepted';
  end if;

  -- =========================================================================
  -- 2. BR-010 External Funding Split (separate from personal & joint, conserved)
  -- =========================================================================
  select
    coalesce(sum(c.amount_sen) filter (where f.owner_kind = 'member' and f.owner_user_id = a), 0),
    coalesce(sum(c.amount_sen) filter (where f.owner_kind = 'external'), 0),
    coalesce(sum(c.amount_sen) filter (where f.owner_kind = 'joint'), 0),
    coalesce(sum(c.amount_sen), 0)
  into personal_sum, ext_sum, joint_sum, total_sum
  from public.contributions c
  join public.funding_sources f on f.household_id = c.household_id and f.id = c.funding_source_id
  where c.household_id = s and c.transaction_id = tx_id;

  if personal_sum <> 3000 or ext_sum <> 2000 or joint_sum <> 7000 or total_sum <> 12000 then
    raise exception 'BR-010 split conservation failed: personal=%, external=%, joint=%, total=%',
      personal_sum, ext_sum, joint_sum, total_sum;
  end if;

  -- Create a 100% external-funded expense and verify idempotency + reuse rejection
  ext_tx_id := public.manual_uat_transaction(
    s,
    ext_req,
    'create',
    jsonb_build_object(
      'description', 'Sponsor-funded expense',
      'kind', 'expense',
      'date', d::text,
      'amount_sen', 5000,
      'personal_sen', 0,
      'external_sen', 5000
    )
  );
  ext_retry_id := public.manual_uat_transaction(
    s,
    ext_req,
    'create',
    jsonb_build_object(
      'description', 'Sponsor-funded expense',
      'kind', 'expense',
      'date', d::text,
      'amount_sen', 5000,
      'personal_sen', 0,
      'external_sen', 5000
    )
  );
  if ext_retry_id <> ext_tx_id then
    raise exception 'Idempotent external-funded create mismatch';
  end if;

  reused := false;
  begin
    perform public.manual_uat_transaction(
      s,
      ext_req,
      'create',
      jsonb_build_object(
        'description', 'Sponsor-funded expense',
        'kind', 'expense',
        'date', d::text,
        'amount_sen', 5000,
        'personal_sen', 0,
        'external_sen', 4000
      )
    );
  exception when unique_violation then
    reused := true;
  end;
  if not reused then
    raise exception 'Conflicting external_sen retry was unexpectedly accepted';
  end if;

  -- Oversized split (personal + external > amount) rejected with 22023
  bad_param := false;
  begin
    perform public.manual_uat_transaction(
      s,
      gen_random_uuid(),
      'create',
      jsonb_build_object(
        'description', 'Oversplit expense',
        'kind', 'expense',
        'date', d::text,
        'amount_sen', 5000,
        'personal_sen', 3000,
        'external_sen', 2500
      )
    );
  exception when invalid_parameter_value then
    bad_param := true;
  end;
  if not bad_param then
    raise exception 'Oversplit personal+external > amount accepted';
  end if;

  -- Income with external_sen > 0 rejected with 22023
  bad_param := false;
  begin
    perform public.manual_uat_transaction(
      s,
      gen_random_uuid(),
      'create',
      jsonb_build_object(
        'description', 'Bad income',
        'kind', 'income',
        'date', d::text,
        'amount_sen', 5000,
        'personal_sen', 0,
        'external_sen', 100
      )
    );
  exception when invalid_parameter_value then
    bad_param := true;
  end;
  if not bad_param then
    raise exception 'Income with external_sen > 0 accepted';
  end if;

  -- =========================================================================
  -- 3. Linked Atomic Lifecycle (maintenance_services & shopping_lists)
  -- =========================================================================
  asset_id := public.create_uat_asset(s, gen_random_uuid(), 'Myvi UAT', 'car', 42000, null, null, null);
  svc_id := public.record_uat_service(
    s,
    asset_id,
    gen_random_uuid(),
    d,
    42500,
    'Workshop UAT',
    '[{"name":"Engine oil","quantity":"1","amount_sen":"25000","interval_days":"180","interval_km":"10000"}]'::jsonb
  );
  svc_tx_id := public.pay_uat_service(s, svc_id, gen_random_uuid(), d, 5000);

  perform public.shopping_uat(s, 'create_list', list_id, jsonb_build_object('name', 'Weekly Groceries', 'date', d::text));
  perform public.shopping_uat(
    s,
    'add_item',
    list_id,
    jsonb_build_object('item', item_id, 'name', 'Rice', 'quantity', 5, 'unit', 'kg', 'estimated_sen', 2000)
  );
  perform public.shopping_uat(
    s,
    'check_item',
    list_id,
    jsonb_build_object('item', item_id, 'checked', true, 'actual_sen', 2200)
  );
  select revision into strict shop_rev from public.shopping_lists where household_id = s and id = list_id;
  shop_tx_id := public.shopping_uat(
    s,
    'checkout',
    list_id,
    jsonb_build_object(
      'request', gen_random_uuid()::text,
      'date', d::text,
      'personal_sen', 1000,
      'merchant', 'Mydin UAT',
      'revision', shop_rev
    )
  );

  -- Generic manual_uat_transaction must still reject editing or deleting linked invoices
  bad_param := false;
  begin
    perform public.manual_uat_transaction(s, svc_tx_id, 'soft_delete', '{}'::jsonb);
  exception when invalid_parameter_value then
    bad_param := true;
  end;
  if not bad_param then
    raise exception 'Generic manual_uat_transaction allowed soft_delete on linked service tx';
  end if;

  bad_param := false;
  begin
    perform public.manual_uat_transaction(
      s,
      shop_tx_id,
      'edit',
      jsonb_build_object(
        'description', 'Illegal edit of linked shopping tx',
        'kind', 'expense',
        'date', d::text,
        'amount_sen', 2200,
        'personal_sen', 1000,
        'revision', 0
      )
    );
  exception when invalid_parameter_value then
    bad_param := true;
  end;
  if not bad_param then
    raise exception 'Generic manual_uat_transaction allowed edit on linked shopping tx';
  end if;

  -- Member B soft-deletes both linked transactions via manage_uat_linked_transaction
  perform public.manage_uat_linked_transaction(s, svc_tx_id, 'soft_delete');
  perform public.manage_uat_linked_transaction(s, shop_tx_id, 'soft_delete');

  if exists (select 1 from public.finance_report_rows where household_id = s and id in (svc_tx_id, shop_tx_id)) then
    raise exception 'Soft-deleted linked transactions still appear in finance_report_rows';
  end if;
  if exists (select 1 from public.shopping_price_history where household_id = s and id = item_id) then
    raise exception 'Soft-deleted shopping transaction still appears in shopping_price_history';
  end if;
  if not exists (
    select 1 from public.uat_transaction_manager
    where household_id = s and id = svc_tx_id and deleted_at is not null and protected_link
  ) then
    raise exception 'Soft-deleted service transaction lost protected_link status';
  end if;

  -- Non-admin Member B MUST be denied restore (42501)
  denied := false;
  begin
    perform public.manage_uat_linked_transaction(s, svc_tx_id, 'restore');
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied then
    raise exception 'Non-admin was allowed to restore linked service transaction';
  end if;

  denied := false;
  begin
    perform public.manage_uat_linked_transaction(s, shop_tx_id, 'restore');
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied then
    raise exception 'Non-admin was allowed to restore linked shopping transaction';
  end if;

  -- Admin restores both linked transactions within 14 days
  perform set_config('request.jwt.claim.sub', a::text, true);
  perform public.manage_uat_linked_transaction(s, svc_tx_id, 'restore');
  perform public.manage_uat_linked_transaction(s, shop_tx_id, 'restore');

  if (select count(*) from public.finance_report_rows where household_id = s and id in (svc_tx_id, shop_tx_id)) <> 2 then
    raise exception 'Restored linked transactions missing from finance_report_rows';
  end if;
  if not exists (select 1 from public.shopping_price_history where household_id = s and id = item_id) then
    raise exception 'Restored shopping transaction missing from shopping_price_history';
  end if;
  if not exists (
    select 1 from public.audit_logs
    where household_id = s and actor_id = a and entity_type = 'transaction' and entity_id = svc_tx_id
      and action = 'restore' and after_data->>'link_type' = 'maintenance_service'
  ) then
    raise exception 'Missing linked restore audit log';
  end if;

  -- Expired linked restore (> 14 days) rejected even for Admin (22023)
  perform public.manage_uat_linked_transaction(s, svc_tx_id, 'soft_delete');
  execute 'reset role';
  update public.transactions
  set deleted_at = now() - interval '15 days'
  where household_id = s and id = svc_tx_id;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', a::text, true);

  bad_param := false;
  begin
    perform public.manage_uat_linked_transaction(s, svc_tx_id, 'restore');
  exception when invalid_parameter_value then
    bad_param := true;
  end;
  if not bad_param then
    raise exception 'Expired linked restore (>14 days) was accepted';
  end if;

  -- =========================================================================
  -- 4. BR-011 Internal Transfers & Savings (idempotent, excluded from expense/income)
  -- =========================================================================
  perform set_config('request.jwt.claim.sub', b::text, true);
  xfer_id := public.record_uat_transfer(s, xfer_req, 'transfer', d, 30000, 'Move to joint account');
  xfer_retry_id := public.record_uat_transfer(s, xfer_req, 'transfer', d, 30000, 'Move to joint account');
  if xfer_retry_id <> xfer_id then
    raise exception 'Expected idempotent transfer retry to return same id';
  end if;

  reused := false;
  begin
    perform public.record_uat_transfer(s, xfer_req, 'transfer', d, 35000, 'Move to joint account');
  exception when unique_violation then
    reused := true;
  end;
  if not reused then
    raise exception 'Conflicting transfer request_id was accepted';
  end if;

  sav_id := public.record_uat_transfer(s, sav_req, 'savings', d, 50000, 'Emergency fund top-up');

  -- Invalid transfer kind rejected with 22023
  bad_param := false;
  begin
    perform public.record_uat_transfer(s, gen_random_uuid(), 'expense', d, 1000, 'Not a transfer');
  exception when invalid_parameter_value then
    bad_param := true;
  end;
  if not bad_param then
    raise exception 'Invalid kind accepted by record_uat_transfer';
  end if;

  -- Verify excluded from expense_sen, income_sen, cash_out_sen, cash_in_sen, and contributions
  if exists (
    select 1 from public.finance_report_rows
    where household_id = s
      and id in (xfer_id, sav_id)
      and (expense_sen <> 0 or income_sen <> 0 or cash_out_sen <> 0 or cash_in_sen <> 0)
  ) then
    raise exception 'Transfer/savings leaked into expense/income/cash totals';
  end if;
  if (
    select coalesce(sum(internal_movement_sen), 0)
    from public.finance_report_rows
    where household_id = s and id in (xfer_id, sav_id)
  ) <> 80000 then
    raise exception 'Expected internal_movement_sen = 80000 for transfer + savings';
  end if;
  if exists (select 1 from public.contributions where household_id = s and transaction_id in (xfer_id, sav_id)) then
    raise exception 'Transfer/savings unexpectedly created contributions rows';
  end if;

  rep := public.uat_finance_report(s, d - 1, d);
  if (rep->'summary'->>'funding_mismatch')::int <> 0
    or (rep->'summary'->>'internal_movement_sen')::bigint <> 80000
    or (rep->'summary'->>'known_expense_sen')::bigint <> 19200
  then
    raise exception 'Finance report summary mismatch: %', rep->'summary';
  end if;

  -- =========================================================================
  -- 5. BR-008 Manual Debt Statement Reconciliation
  -- =========================================================================
  debt_id := public.create_uat_debt(s, gen_random_uuid(), 'Home Loan UAT', 'payable', 50000, d - 10);
  perform public.settle_uat_debt(s, debt_id, gen_random_uuid(), 12000, 500, d, 2000);

  -- Remaining principal is 38000; test positive, negative, and zero variance
  recon_pos := public.reconcile_uat_debt_statement(s, debt_id, d, 38450, 'Bank fee difference');
  if (recon_pos->>'system_balance_sen')::bigint <> 38000
    or (recon_pos->>'statement_balance_sen')::bigint <> 38450
    or (recon_pos->>'difference_sen')::bigint <> 450
  then
    raise exception 'Positive debt reconciliation mismatch: %', recon_pos;
  end if;

  recon_neg := public.reconcile_uat_debt_statement(s, debt_id, d, 37500, 'Rebate');
  if (recon_neg->>'difference_sen')::bigint <> -500 then
    raise exception 'Negative debt reconciliation mismatch: %', recon_neg;
  end if;

  recon_zero := public.reconcile_uat_debt_statement(s, debt_id, d, 38000, null);
  if (recon_zero->>'difference_sen')::bigint <> 0 then
    raise exception 'Zero debt reconciliation mismatch: %', recon_zero;
  end if;

  if not exists (
    select 1 from public.audit_logs
    where household_id = s
      and actor_id = b
      and entity_type = 'debt_statement_reconciliation'
      and entity_id = (recon_pos->>'id')::uuid
      and action = 'create'
      and (after_data->>'difference_sen')::bigint = 450
  ) then
    raise exception 'Missing debt statement reconciliation audit log';
  end if;

  -- Direct client insert into debt_statement_reconciliations must be denied
  denied := false;
  begin
    insert into public.debt_statement_reconciliations(
      household_id, debt_id, statement_on, statement_balance_sen, system_balance_sen, reconciled_by
    ) values (s, debt_id, d, 38000, 38000, b);
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied then
    raise exception 'Direct insert into debt_statement_reconciliations was allowed';
  end if;

  -- =========================================================================
  -- 6. Access Control: Parent household, Outsider, Unauthenticated, Anon
  -- =========================================================================
  -- Parent (non-UAT) household denied (42501)
  perform set_config('request.jwt.claim.sub', a::text, true);

  denied := false;
  begin
    perform public.manual_uat_transaction(h, gen_random_uuid(), 'create', jsonb_build_object('description','X','kind','expense','date',d::text,'amount_sen',100,'personal_sen',0));
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household allowed on manual_uat_transaction'; end if;

  denied := false;
  begin
    perform public.manage_uat_linked_transaction(h, svc_tx_id, 'soft_delete');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household allowed on manage_uat_linked_transaction'; end if;

  denied := false;
  begin
    perform public.record_uat_transfer(h, gen_random_uuid(), 'transfer', d, 100, 'Parent transfer');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household allowed on record_uat_transfer'; end if;

  denied := false;
  begin
    perform public.reconcile_uat_debt_statement(h, debt_id, d, 100, null);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Parent household allowed on reconcile_uat_debt_statement'; end if;

  -- Outsider denied (42501) and sees 0 rows in debt_statement_reconciliations
  perform set_config('request.jwt.claim.sub', o::text, true);

  if (select count(*) from public.debt_statement_reconciliations where household_id = s) <> 0 then
    raise exception 'Outsider can read debt_statement_reconciliations';
  end if;

  denied := false;
  begin
    perform public.manual_uat_transaction(s, tx_id, 'edit', jsonb_build_object('description','Hack','kind','expense','date',d::text,'amount_sen',100,'personal_sen',0,'revision',1));
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider allowed on manual_uat_transaction'; end if;

  denied := false;
  begin
    perform public.manage_uat_linked_transaction(s, shop_tx_id, 'soft_delete');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider allowed on manage_uat_linked_transaction'; end if;

  denied := false;
  begin
    perform public.record_uat_transfer(s, gen_random_uuid(), 'savings', d, 100, 'Outsider savings');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider allowed on record_uat_transfer'; end if;

  denied := false;
  begin
    perform public.reconcile_uat_debt_statement(s, debt_id, d, 100, null);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Outsider allowed on reconcile_uat_debt_statement'; end if;

  -- Unauthenticated (missing auth.uid) denied (42501)
  perform set_config('request.jwt.claim.sub', '', true);

  denied := false;
  begin
    perform public.record_uat_transfer(s, gen_random_uuid(), 'transfer', d, 100, 'Anon transfer');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Unauthenticated allowed on record_uat_transfer'; end if;

  denied := false;
  begin
    perform public.manage_uat_linked_transaction(s, shop_tx_id, 'soft_delete');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Unauthenticated allowed on manage_uat_linked_transaction'; end if;

  denied := false;
  begin
    perform public.reconcile_uat_debt_statement(s, debt_id, d, 100, null);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'Unauthenticated allowed on reconcile_uat_debt_statement'; end if;

  execute 'reset role';

  -- Anon role must NOT have EXECUTE on any public or private RPC or SELECT on reconciliations
  if has_function_privilege('anon', 'public.manual_uat_transaction(uuid,uuid,text,jsonb)', 'EXECUTE')
    or has_function_privilege('anon', 'zaimu_private.manual_uat_transaction(uuid,uuid,text,jsonb)', 'EXECUTE')
    or has_function_privilege('anon', 'public.manage_uat_linked_transaction(uuid,uuid,text)', 'EXECUTE')
    or has_function_privilege('anon', 'zaimu_private.manage_uat_linked_transaction(uuid,uuid,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.record_uat_transfer(uuid,uuid,text,date,bigint,text)', 'EXECUTE')
    or has_function_privilege('anon', 'zaimu_private.record_uat_transfer(uuid,uuid,text,date,bigint,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.reconcile_uat_debt_statement(uuid,uuid,date,bigint,text)', 'EXECUTE')
    or has_function_privilege('anon', 'zaimu_private.reconcile_uat_debt_statement(uuid,uuid,date,bigint,text)', 'EXECUTE')
    or has_table_privilege('anon', 'public.debt_statement_reconciliations', 'SELECT')
  then
    raise exception 'Anon role has unexpected W3 privileges';
  end if;
end $test$;
rollback;
select 'PASS W3 financial rights (BR-031), external split (BR-010), linked lifecycle, transfers/savings (BR-011), debt reconciliation (BR-008) & access control' result;
