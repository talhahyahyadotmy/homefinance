-- V2.12: Historical Asset Service Mode (Periodical Service Maintenance) & Service Meta Edit
-- 1) Adds `is_historical` boolean to `public.maintenance_services` so backdated old receipts
--    appear in Asset timeline & lifetime maintenance spend WITHOUT creating unpaid-invoice alerts
--    or polluting monthly Perbelanjaan ledger.
-- 2) Excludes `is_historical` rows from `public.financial_calendar` unpaid_service events.
-- 3) Extends `record_uat_service` with `p_is_historical` (default false) and auto-advances `assets.odometer_km`.
-- 4) Adds `update_uat_service_meta` RPC so members can edit Mileage (km), Workshop, or Service Date later.

alter table public.maintenance_services
  add column if not exists is_historical boolean not null default false;

create or replace view public.financial_calendar with (security_invoker = true) as
select b.household_id, 'bill:' || b.id::text as event_id, 'bill'::text as event_type, c.name as title, b.due_on as due_on, b.outstanding_sen::numeric as amount_sen, b.is_estimate as is_estimate
from public.commitment_balances b
join public.commitments c on c.household_id = b.household_id and c.id = b.commitment_id
where b.outstanding_sen > 0
union all
select s.household_id, 'service:' || s.id::text, 'unpaid_service', a.name || ' · unpaid service', s.serviced_on, s.invoice_total_sen::numeric, false
from public.maintenance_services s
join public.assets a on a.household_id = s.household_id and a.id = s.asset_id
where s.transaction_id is null
  and s.invoice_total_sen > 0
  and not s.is_historical
union all
select d.household_id, 'maintenance:' || d.asset_id::text || ':' || lower(trim(d.name)), 'maintenance', a.name || ' · ' || d.name, d.next_due_on, null::numeric, true
from public.maintenance_due d
join public.assets a on a.household_id = d.household_id and a.id = d.asset_id
where d.next_due_on is not null
union all
select a.household_id, 'asset:' || a.id::text || ':' || v.kind, v.kind, a.name || ' · ' || v.kind, v.dt, null::numeric, true
from public.assets a
cross join lateral (values ('road_tax', a.road_tax_until), ('insurance', a.insurance_until), ('warranty', a.warranty_until)) v(kind, dt)
where v.dt is not null
union all
select l.household_id, 'shop:' || l.id::text, 'shopping', l.name, l.planned_on,
  case when count(i.id) > 0 and count(coalesce(i.actual_sen, i.estimated_sen)) = count(i.id) then sum(coalesce(i.actual_sen, i.estimated_sen)) else null end::numeric, true
from public.shopping_lists l
left join public.shopping_items i on i.household_id = l.household_id and i.list_id = l.id
where l.transaction_id is null
group by l.household_id, l.id, l.name, l.planned_on;

revoke all on public.financial_calendar from public, anon, authenticated;
grant select on public.financial_calendar to authenticated;

-- Extend record_uat_service with optional p_is_historical boolean default false + auto-advance asset odometer
create or replace function zaimu_private.record_uat_service(
  p_household uuid,
  p_asset uuid,
  p_request uuid,
  p_date date,
  p_km integer,
  p_merchant text,
  p_items jsonb,
  p_is_historical boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  r public.maintenance_services%rowtype;
  asset public.assets%rowtype;
  total bigint;
  item jsonb;
  canonical jsonb;
  v_hist boolean := coalesce(p_is_historical, false);
begin
  if a is null
    or p_request is null
    or p_date is null
    or p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date
    or p_km < 0
    or p_km > 10000000
    or p_merchant is null
    or length(trim(p_merchant)) > 120
    or p_items is null
    or jsonb_typeof(p_items) <> 'array'
  then
    raise exception 'Invalid service' using errcode = '22023';
  end if;

  if jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Invalid item count' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) <> 'object'
      or coalesce(length(trim(item->>'name')), 0) not between 1 and 120
      or coalesce(item->>'quantity', '') !~ '^[0-9]{1,4}$'
      or coalesce(item->>'amount_sen', '') !~ '^[0-9]{1,10}$'
      or coalesce(item->>'interval_days', '') !~ '^([0-9]{1,5})?$'
      or coalesce(item->>'interval_km', '') !~ '^([0-9]{1,7})?$'
    then
      raise exception 'Invalid item' using errcode = '22023';
    end if;
    if (item->>'quantity')::int not between 1 and 1000
      or (item->>'amount_sen')::bigint > 1000000000
      or nullif(item->>'interval_days', '')::int not between 1 and 36500
      or nullif(item->>'interval_km', '')::int not between 1 and 1000000
      or (nullif(item->>'interval_km', '') is not null and p_km is null)
    then
      raise exception 'Invalid item values' using errcode = '22023';
    end if;
  end loop;

  if (select count(distinct lower(trim(value->>'name'))) from jsonb_array_elements(p_items)) <> jsonb_array_length(p_items) then
    raise exception 'Duplicate service item name' using errcode = '22023';
  end if;

  select sum((value->>'amount_sen')::bigint) into total from jsonb_array_elements(p_items);
  if total > 1000000000 then
    raise exception 'Invoice too large' using errcode = '22023';
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'name', trim(value->>'name'),
      'quantity', (value->>'quantity')::int,
      'amount_sen', (value->>'amount_sen')::bigint,
      'interval_days', nullif(value->>'interval_days', '')::int,
      'interval_km', nullif(value->>'interval_km', '')::int
    )
    order by lower(trim(value->>'name'))
  )
  into canonical
  from jsonb_array_elements(p_items);

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into asset from public.assets where household_id = p_household and id = p_asset for update;
  if not found then
    raise exception 'Asset not found' using errcode = '22023';
  end if;

  select * into r from public.maintenance_services where household_id = p_household and id = p_request;
  if found then
    if r.asset_id = p_asset
      and r.serviced_on = p_date
      and r.odometer_km is not distinct from p_km
      and r.merchant = trim(p_merchant)
      and r.is_historical = v_hist
      and r.created_by = a
      and canonical = (
        select jsonb_agg(
          jsonb_build_object(
            'name', i.name,
            'quantity', i.quantity,
            'amount_sen', i.amount_sen,
            'interval_days', i.interval_days,
            'interval_km', i.interval_km
          )
          order by lower(trim(i.name))
        )
        from public.maintenance_items i
        where i.household_id = p_household and i.service_id = r.id
      )
    then
      return r.id;
    end if;
    raise exception 'Request reused' using errcode = '23505';
  end if;

  insert into public.maintenance_services (
    id, household_id, asset_id, serviced_on, odometer_km, merchant, invoice_total_sen, is_historical, created_by
  )
  values (
    p_request, p_household, p_asset, p_date, p_km, trim(p_merchant), total, v_hist, a
  )
  returning * into r;

  insert into public.maintenance_items (household_id, service_id, name, quantity, amount_sen, interval_days, interval_km)
  select
    p_household,
    r.id,
    value->>'name',
    (value->>'quantity')::int,
    (value->>'amount_sen')::bigint,
    (value->>'interval_days')::int,
    (value->>'interval_km')::int
  from jsonb_array_elements(canonical);

  if p_km is not null and (asset.odometer_km is null or p_km > asset.odometer_km) then
    update public.assets
    set odometer_km = p_km
    where household_id = p_household and id = p_asset;
  end if;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, after_data)
  values (p_household, a, 'maintenance_service', r.id, 'create', to_jsonb(r) || jsonb_build_object('items', canonical));

  return r.id;
end $$;

revoke all on function zaimu_private.record_uat_service(uuid, uuid, uuid, date, integer, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function zaimu_private.record_uat_service(uuid, uuid, uuid, date, integer, text, jsonb, boolean) to authenticated;

drop function if exists public.record_uat_service(uuid, uuid, uuid, date, integer, text, jsonb);
create or replace function public.record_uat_service(
  p_household uuid,
  p_asset uuid,
  p_request uuid,
  p_date date,
  p_km integer,
  p_merchant text,
  p_items jsonb,
  p_is_historical boolean default false
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.record_uat_service(p_household, p_asset, p_request, p_date, p_km, p_merchant, p_items, p_is_historical);
$$;

revoke all on function public.record_uat_service(uuid, uuid, uuid, date, integer, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.record_uat_service(uuid, uuid, uuid, date, integer, text, jsonb, boolean) to authenticated;

-- Update metadata (date, odometer_km, workshop) on an existing service record
create or replace function zaimu_private.update_uat_service_meta(
  p_household uuid,
  p_service uuid,
  p_date date,
  p_km integer,
  p_merchant text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  oldrow public.maintenance_services%rowtype;
  newrow public.maintenance_services%rowtype;
  v_merchant text := trim(coalesce(p_merchant, ''));
begin
  if a is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_household is null
    or p_service is null
    or p_date is null
    or p_date > (now() at time zone 'Asia/Kuala_Lumpur')::date
    or (p_km is not null and (p_km < 0 or p_km > 10000000))
    or length(v_merchant) > 120
  then
    raise exception 'Invalid service metadata' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for share;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into oldrow
  from public.maintenance_services
  where household_id = p_household and id = p_service
  for update;
  if not found then
    raise exception 'Service record not found' using errcode = '22023';
  end if;

  update public.maintenance_services
  set
    serviced_on = p_date,
    odometer_km = p_km,
    merchant = v_merchant
  where household_id = p_household and id = p_service
  returning * into newrow;

  if p_km is not null then
    update public.assets
    set odometer_km = greatest(coalesce(odometer_km, 0), p_km)
    where household_id = p_household and id = oldrow.asset_id;
  end if;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (p_household, a, 'maintenance_service', p_service, 'update', to_jsonb(oldrow), to_jsonb(newrow));

  return true;
end $$;

revoke all on function zaimu_private.update_uat_service_meta(uuid, uuid, date, integer, text) from public, anon, authenticated;

create or replace function public.update_uat_service_meta(
  p_household uuid,
  p_service uuid,
  p_date date,
  p_km integer,
  p_merchant text
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select zaimu_private.update_uat_service_meta(p_household, p_service, p_date, p_km, p_merchant);
$$;

revoke all on function public.update_uat_service_meta(uuid, uuid, date, integer, text) from public, anon, authenticated;
grant execute on function public.update_uat_service_meta(uuid, uuid, date, integer, text) to authenticated;
