-- V2.4 (Pilihan 1): Backward-compatible optional preview fields for debt_accounts, assets, and shopping_items.
-- All new columns are nullable or defaulted cleanly so existing records and RPC callers keep working with zero drift.

-- 1. debt_accounts optional preview fields (Ansuran Bulanan, Pemilik Akaun, Kategori, Institusi, Hari Matang)
alter table public.debt_accounts
  add column monthly_installment_sen bigint check (monthly_installment_sen is null or monthly_installment_sen between 0 and 1000000000000),
  add column owner_scope text not null default 'joint' check (owner_scope in ('joint', 'member')),
  add column owner_user_id uuid,
  add column debt_category text check (debt_category is null or debt_category in ('home', 'vehicle', 'education', 'credit_card', 'personal', 'other')),
  add column lender text check (lender is null or length(trim(lender)) between 1 and 120),
  add column due_day integer check (due_day is null or due_day between 1 and 31),
  add constraint debt_accounts_owner_scope_consistency check (
    (owner_scope = 'joint' and owner_user_id is null)
    or (owner_scope = 'member' and owner_user_id is not null)
  ),
  add constraint debt_accounts_owner_member_fkey
    foreign key (household_id, owner_user_id)
    references public.household_members(household_id, user_id);

create index debt_accounts_owner_idx on public.debt_accounts(household_id, owner_scope, owner_user_id);

create or replace view public.debt_balances with (security_invoker = true) as
select
  d.id,
  d.household_id,
  d.name,
  d.direction,
  d.opening_on,
  d.opening_principal_sen,
  coalesce(s.principal_sen, 0) as settled_principal_sen,
  d.opening_principal_sen - coalesce(s.principal_sen, 0) as remaining_principal_sen,
  coalesce(s.interest_sen, 0) as interest_sen,
  d.monthly_installment_sen,
  d.owner_scope,
  d.owner_user_id,
  d.debt_category,
  d.lender,
  d.due_day,
  d.created_by
from public.debt_accounts d
left join lateral (
  select sum(x.principal_sen) as principal_sen, sum(x.interest_sen) as interest_sen
  from public.debt_settlements x
  join public.transactions t
    on t.household_id = x.household_id
   and t.id = x.transaction_id
   and t.deleted_at is null
  where x.household_id = d.household_id
    and x.debt_id = d.id
) s on true;

revoke all on public.debt_balances from public, anon, authenticated;
grant select on public.debt_balances to authenticated;

drop function if exists public.create_uat_debt(uuid, uuid, text, text, bigint, date);
drop function if exists zaimu_private.create_uat_debt(uuid, uuid, text, text, bigint, date);

create function zaimu_private.create_uat_debt(
  p_household uuid,
  p_request uuid,
  p_name text,
  p_direction text,
  p_principal bigint,
  p_opening date,
  p_monthly_installment_sen bigint default null,
  p_owner_scope text default 'joint',
  p_owner_user_id uuid default null,
  p_debt_category text default null,
  p_lender text default null,
  p_due_day integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  d public.debt_accounts%rowtype;
  v_owner_scope text := coalesce(nullif(trim(p_owner_scope), ''), 'joint');
  v_owner_uid uuid;
  v_category text := nullif(trim(coalesce(p_debt_category, '')), '');
  v_lender text := nullif(trim(coalesce(p_lender, '')), '');
begin
  if a is null
    or p_request is null
    or p_name is null
    or length(trim(p_name)) not between 1 and 120
    or p_direction is null
    or p_direction not in ('payable', 'receivable')
    or p_principal is null
    or p_principal not between 1 and 1000000000000
    or p_opening is null
    or p_opening > (now() at time zone 'Asia/Kuala_Lumpur')::date
  then
    raise exception 'Invalid opening debt' using errcode = '22023';
  end if;

  if p_monthly_installment_sen is not null
    and p_monthly_installment_sen not between 0 and 1000000000000
  then
    raise exception 'Invalid monthly installment' using errcode = '22023';
  end if;

  if v_owner_scope not in ('joint', 'member') then
    raise exception 'Invalid owner scope' using errcode = '22023';
  end if;

  if v_owner_scope = 'joint' then
    v_owner_uid := null;
  else
    if p_owner_user_id is null then
      raise exception 'Missing owner user' using errcode = '22023';
    end if;
    v_owner_uid := p_owner_user_id;
  end if;

  if v_category is not null
    and v_category not in ('home', 'vehicle', 'education', 'credit_card', 'personal', 'other')
  then
    raise exception 'Invalid debt category' using errcode = '22023';
  end if;

  if v_lender is not null and length(v_lender) not between 1 and 120 then
    raise exception 'Invalid lender name' using errcode = '22023';
  end if;

  if p_due_day is not null and p_due_day not between 1 and 31 then
    raise exception 'Invalid due day' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if v_owner_scope = 'member' then
    perform 1 from public.household_members where household_id = p_household and user_id = v_owner_uid and active;
    if not found then
      raise exception 'Invalid owner member' using errcode = '22023';
    end if;
  end if;

  select * into d from public.debt_accounts where household_id = p_household and id = p_request;
  if found then
    if d.name = trim(p_name)
      and d.direction = p_direction
      and d.opening_principal_sen = p_principal
      and d.opening_on = p_opening
      and d.created_by = a
      and d.monthly_installment_sen is not distinct from p_monthly_installment_sen
      and d.owner_scope = v_owner_scope
      and d.owner_user_id is not distinct from v_owner_uid
      and d.debt_category is not distinct from v_category
      and d.lender is not distinct from v_lender
      and d.due_day is not distinct from p_due_day
    then
      return d.id;
    end if;
    raise exception 'Request reused' using errcode = '23505';
  end if;

  insert into public.debt_accounts(
    id, household_id, name, direction, opening_principal_sen, opening_on, created_by,
    monthly_installment_sen, owner_scope, owner_user_id, debt_category, lender, due_day
  )
  values (
    p_request, p_household, trim(p_name), p_direction, p_principal, p_opening, a,
    p_monthly_installment_sen, v_owner_scope, v_owner_uid, v_category, v_lender, p_due_day
  )
  returning * into d;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, after_data)
  values (p_household, a, 'debt_account', d.id, 'create', to_jsonb(d));

  return d.id;
end $$;

revoke all on function zaimu_private.create_uat_debt(uuid, uuid, text, text, bigint, date, bigint, text, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function zaimu_private.create_uat_debt(uuid, uuid, text, text, bigint, date, bigint, text, uuid, text, text, integer) to authenticated;

create function public.create_uat_debt(
  p_household uuid,
  p_request uuid,
  p_name text,
  p_direction text,
  p_principal bigint,
  p_opening date,
  p_monthly_installment_sen bigint default null,
  p_owner_scope text default 'joint',
  p_owner_user_id uuid default null,
  p_debt_category text default null,
  p_lender text default null,
  p_due_day integer default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.create_uat_debt(
    p_household, p_request, p_name, p_direction, p_principal, p_opening,
    p_monthly_installment_sen, p_owner_scope, p_owner_user_id, p_debt_category, p_lender, p_due_day
  );
$$;

revoke all on function public.create_uat_debt(uuid, uuid, text, text, bigint, date, bigint, text, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.create_uat_debt(uuid, uuid, text, text, bigint, date, bigint, text, uuid, text, text, integer) to authenticated;

-- 2. assets optional preview fields (No. Siri, No. Plat, Kedai, Harga Belian, jenis 'gadget')
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.assets'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%asset_type%';
  if c_name is not null then
    execute format('alter table public.assets drop constraint %I', c_name);
  end if;
end $$;

alter table public.assets
  add constraint assets_asset_type_check
    check (asset_type in ('car', 'motorcycle', 'air_conditioner', 'appliance', 'gadget', 'property', 'other')),
  add column serial_no text check (serial_no is null or length(trim(serial_no)) between 1 and 120),
  add column plate_no text check (plate_no is null or length(trim(plate_no)) between 1 and 40),
  add column merchant text check (merchant is null or length(trim(merchant)) between 1 and 120),
  add column purchase_price_sen bigint check (purchase_price_sen is null or purchase_price_sen between 0 and 1000000000000);

drop function if exists public.create_uat_asset(uuid, uuid, text, text, integer, date, date, date);
drop function if exists zaimu_private.create_uat_asset(uuid, uuid, text, text, integer, date, date, date);

create function zaimu_private.create_uat_asset(
  p_household uuid,
  p_request uuid,
  p_name text,
  p_type text,
  p_km integer,
  p_road_tax date,
  p_insurance date,
  p_warranty date,
  p_serial_no text default null,
  p_plate_no text default null,
  p_merchant text default null,
  p_purchase_price_sen bigint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  r public.assets%rowtype;
  v_serial text := nullif(trim(coalesce(p_serial_no, '')), '');
  v_plate text := nullif(trim(coalesce(p_plate_no, '')), '');
  v_merchant text := nullif(trim(coalesce(p_merchant, '')), '');
begin
  if a is null
    or p_request is null
    or p_name is null
    or length(trim(p_name)) not between 1 and 120
    or p_type is null
    or p_type not in ('car', 'motorcycle', 'air_conditioner', 'appliance', 'gadget', 'property', 'other')
    or (p_km is not null and (p_km < 0 or p_km > 10000000))
  then
    raise exception 'Invalid asset' using errcode = '22023';
  end if;

  if v_serial is not null and length(v_serial) > 120 then
    raise exception 'Invalid serial number' using errcode = '22023';
  end if;
  if v_plate is not null and length(v_plate) > 40 then
    raise exception 'Invalid plate number' using errcode = '22023';
  end if;
  if v_merchant is not null and length(v_merchant) > 120 then
    raise exception 'Invalid merchant name' using errcode = '22023';
  end if;
  if p_purchase_price_sen is not null and p_purchase_price_sen not between 0 and 1000000000000 then
    raise exception 'Invalid purchase price' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into r from public.assets where household_id = p_household and id = p_request;
  if found then
    if r.name = trim(p_name)
      and r.asset_type = p_type
      and r.odometer_km is not distinct from p_km
      and r.road_tax_until is not distinct from p_road_tax
      and r.insurance_until is not distinct from p_insurance
      and r.warranty_until is not distinct from p_warranty
      and r.serial_no is not distinct from v_serial
      and r.plate_no is not distinct from v_plate
      and r.merchant is not distinct from v_merchant
      and r.purchase_price_sen is not distinct from p_purchase_price_sen
      and r.created_by = a
    then
      return r.id;
    end if;
    raise exception 'Request reused' using errcode = '23505';
  end if;

  insert into public.assets(
    id, household_id, name, asset_type, odometer_km, road_tax_until, insurance_until, warranty_until,
    serial_no, plate_no, merchant, purchase_price_sen, created_by
  )
  values (
    p_request, p_household, trim(p_name), p_type, p_km, p_road_tax, p_insurance, p_warranty,
    v_serial, v_plate, v_merchant, p_purchase_price_sen, a
  )
  returning * into r;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, after_data)
  values (p_household, a, 'asset', r.id, 'create', to_jsonb(r));

  return r.id;
end $$;

revoke all on function zaimu_private.create_uat_asset(uuid, uuid, text, text, integer, date, date, date, text, text, text, bigint) from public, anon, authenticated;
grant execute on function zaimu_private.create_uat_asset(uuid, uuid, text, text, integer, date, date, date, text, text, text, bigint) to authenticated;

create function public.create_uat_asset(
  p_household uuid,
  p_request uuid,
  p_name text,
  p_type text,
  p_km integer,
  p_road_tax date,
  p_insurance date,
  p_warranty date,
  p_serial_no text default null,
  p_plate_no text default null,
  p_merchant text default null,
  p_purchase_price_sen bigint default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.create_uat_asset(
    p_household, p_request, p_name, p_type, p_km, p_road_tax, p_insurance, p_warranty,
    p_serial_no, p_plate_no, p_merchant, p_purchase_price_sen
  );
$$;

revoke all on function public.create_uat_asset(uuid, uuid, text, text, integer, date, date, date, text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.create_uat_asset(uuid, uuid, text, text, integer, date, date, date, text, text, text, bigint) to authenticated;

-- 3. shopping_items created_by actor attribution
alter table public.shopping_items
  add column created_by uuid,
  add constraint shopping_items_created_by_fkey
    foreign key (household_id, created_by)
    references public.household_members(household_id, user_id);

update public.shopping_items i
set created_by = l.created_by
from public.shopping_lists l
where l.household_id = i.household_id
  and l.id = i.list_id
  and i.created_by is null;

create or replace function zaimu_private.shopping_uat(
  p_household uuid,
  p_action text,
  p_list uuid,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  l public.shopping_lists%rowtype;
  i public.shopping_items%rowtype;
  n public.shopping_items%rowtype;
  t public.transactions%rowtype;
  req uuid;
  nm text;
  dt date;
  q numeric;
  u text;
  est bigint;
  actual bigint;
  personal bigint;
  total bigint;
  own uuid;
  joint uuid;
  cat uuid;
  merchant_name text;
  before_data jsonb;
  after_data jsonb;
  entity uuid;
  entity_type text;
  audit_action text := 'create';
begin
  if a is null or p_list is null or p_action is null or p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid request' using errcode = '22023';
  end if;
  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then raise exception 'UAT only' using errcode = '42501'; end if;
  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;

  select * into l from public.shopping_lists where household_id = p_household and id = p_list for update;

  if p_action = 'create_list' then
    nm := trim(p_payload->>'name');
    dt := (p_payload->>'date')::date;
    if nm is null or length(nm) not between 1 and 120 or dt is null then
      raise exception 'Invalid list' using errcode = '22023';
    end if;
    if l.id is not null then
      if l.name = nm and l.planned_on = dt and l.created_by = a then return l.id; end if;
      raise exception 'Request reused' using errcode = '23505';
    end if;
    insert into public.shopping_lists(id, household_id, name, planned_on, created_by)
    values (p_list, p_household, nm, dt, a)
    returning * into l;
    entity := l.id;
    entity_type := 'shopping_list';
    after_data := to_jsonb(l);
  else
    if l.id is null then raise exception 'List missing' using errcode = '22023'; end if;

    if p_action = 'checkout' then
      req := (p_payload->>'request')::uuid;
      dt := (p_payload->>'date')::date;
      personal := (p_payload->>'personal_sen')::bigint;
      merchant_name := trim(p_payload->>'merchant');
      if req is null or dt is null or dt > (now() at time zone 'Asia/Kuala_Lumpur')::date or personal is null or personal < 0 or merchant_name is null or length(merchant_name) not between 1 and 120 then
        raise exception 'Invalid checkout' using errcode = '22023';
      end if;
      if l.transaction_id is not null then
        select * into t from public.transactions where household_id = p_household and id = l.transaction_id;
        if t.request_id = req and t.recorded_by = a and t.occurred_on = dt and l.merchant = merchant_name and t.deleted_at is null
          and coalesce((select sum(c.amount_sen) from public.contributions c join public.funding_sources f on f.household_id = c.household_id and f.id = c.funding_source_id where c.household_id = p_household and c.transaction_id = t.id and f.owner_kind = 'member' and f.owner_user_id = a), 0) = personal
        then
          return t.id;
        end if;
        raise exception 'List already purchased' using errcode = '23505';
      end if;
      if exists(select 1 from public.shopping_items where household_id = p_household and list_id = p_list and (not checked or actual_sen is null)) then
        raise exception 'Confirm all items and actual prices' using errcode = '22023';
      end if;
      select coalesce(sum(actual_sen), 0) into total from public.shopping_items where household_id = p_household and list_id = p_list;
      if total <= 0 or total > 1000000000 or personal > total then
        raise exception 'Invalid total' using errcode = '22023';
      end if;
      select id into own from public.funding_sources where household_id = p_household and owner_kind = 'member' and owner_user_id = a and archived_at is null order by id limit 1;
      select id into joint from public.funding_sources where household_id = p_household and owner_kind = 'joint' and archived_at is null order by id limit 1;
      if (personal > 0 and own is null) or (total > personal and joint is null) then
        raise exception 'Sync funding sources' using errcode = '22023';
      end if;
      select id into cat from public.categories where household_id = p_household and name = 'UAT only' and archived_at is null;
      insert into public.transactions(household_id, category_id, recorded_by, paid_by, kind, amount_sen, occurred_on, description, request_id)
      values (p_household, cat, a, a, 'expense', total, dt, 'Shopping (UAT): ' || l.name, req)
      returning * into t;
      if personal > 0 then
        insert into public.contributions(household_id, transaction_id, funding_source_id, amount_sen) values (p_household, t.id, own, personal);
      end if;
      if total > personal then
        insert into public.contributions(household_id, transaction_id, funding_source_id, amount_sen) values (p_household, t.id, joint, total - personal);
      end if;
      before_data := to_jsonb(l);
      update public.shopping_lists set transaction_id = t.id, merchant = merchant_name where household_id = p_household and id = p_list returning * into l;
      insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
      values
        (p_household, a, 'shopping_list', p_list, 'update', before_data, to_jsonb(l)),
        (p_household, a, 'transaction', t.id, 'create', null, to_jsonb(t) || jsonb_build_object('shopping_list_id', p_list));
      return t.id;
    end if;

    if l.transaction_id is not null then raise exception 'Purchased list immutable' using errcode = '22023'; end if;

    req := (p_payload->>'item')::uuid;
    if req is null then raise exception 'Missing item' using errcode = '22023'; end if;
    select * into i from public.shopping_items where household_id = p_household and list_id = p_list and id = req for update;

    if p_action = 'add_item' then
      nm := trim(p_payload->>'name');
      q := (p_payload->>'quantity')::numeric;
      u := p_payload->>'unit';
      est := (p_payload->>'estimated_sen')::bigint;
      if nm is null or length(nm) not between 1 and 120 or q is null or q <= 0 or q > 1000000 or q <> round(q, 3) or u is null or u not in ('unit', 'kg', 'g', 'l', 'ml') or est < 0 or est > 1000000000 then
        raise exception 'Invalid item' using errcode = '22023';
      end if;
      if i.id is not null then
        if i.name = nm and i.quantity = q and i.unit = u and i.estimated_sen is not distinct from est then return i.id; end if;
        raise exception 'Item request reused' using errcode = '23505';
      end if;
      if (select count(*) from public.shopping_items where household_id = p_household and list_id = p_list) >= 100 then
        raise exception 'List item limit' using errcode = '22023';
      end if;
      insert into public.shopping_items(id, household_id, list_id, name, quantity, unit, estimated_sen, created_by)
      values (req, p_household, p_list, nm, q, u, est, a)
      returning * into n;
    elsif p_action = 'check_item' then
      if i.id is null or jsonb_typeof(p_payload->'checked') is distinct from 'boolean' then
        raise exception 'Invalid item' using errcode = '22023';
      end if;
      actual := (p_payload->>'actual_sen')::bigint;
      if actual < 0 or actual > 1000000000 then raise exception 'Invalid price' using errcode = '22023'; end if;
      if i.checked = (p_payload->>'checked')::boolean and i.actual_sen is not distinct from actual then return i.id; end if;
      before_data := to_jsonb(i);
      audit_action := 'update';
      update public.shopping_items
      set checked = (p_payload->>'checked')::boolean,
          actual_sen = actual
      where household_id = p_household and list_id = p_list and id = req
      returning * into n;
    else
      raise exception 'Unknown action' using errcode = '22023';
    end if;

    entity := n.id;
    entity_type := 'shopping_item';
    after_data := to_jsonb(n);
  end if;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (p_household, a, entity_type, entity, audit_action, before_data, after_data);
  return entity;
end $$;

revoke all on function zaimu_private.shopping_uat(uuid, text, uuid, jsonb) from public, anon, authenticated;
