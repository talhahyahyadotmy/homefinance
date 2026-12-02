-- Asset/service records. All writes restricted to the isolated UAT household.
create table public.assets (
 id uuid primary key, household_id uuid not null references public.households(id),
 name text not null check(length(trim(name)) between 1 and 120),
 asset_type text not null check(asset_type in ('car','motorcycle','air_conditioner','appliance','property','other')),
 odometer_km integer check(odometer_km>=0), road_tax_until date, insurance_until date, warranty_until date,
 created_by uuid not null, created_at timestamptz not null default now(),
 unique(household_id,id),
 foreign key(household_id,created_by) references public.household_members(household_id,user_id)
);
create table public.maintenance_services (
 id uuid primary key, household_id uuid not null, asset_id uuid not null,
 serviced_on date not null, odometer_km integer check(odometer_km>=0),
 merchant text not null check(length(trim(merchant))<=120),
 invoice_total_sen bigint not null check(invoice_total_sen between 0 and 1000000000),
 transaction_id uuid, created_by uuid not null, created_at timestamptz not null default now(),
 unique(household_id,id),unique(household_id,transaction_id),
 foreign key(household_id,asset_id) references public.assets(household_id,id),
 foreign key(household_id,transaction_id) references public.transactions(household_id,id),
 foreign key(household_id,created_by) references public.household_members(household_id,user_id)
);
create table public.maintenance_items (
 id uuid primary key default gen_random_uuid(), household_id uuid not null, service_id uuid not null,
 name text not null check(length(trim(name)) between 1 and 120),
 quantity integer not null check(quantity between 1 and 1000),
 amount_sen bigint not null check(amount_sen between 0 and 1000000000),
 interval_days integer check(interval_days between 1 and 36500),
 interval_km integer check(interval_km between 1 and 1000000),
 foreign key(household_id,service_id) references public.maintenance_services(household_id,id)
);
create index assets_household_member_idx on public.assets(household_id,created_by);
create index maintenance_services_asset_idx on public.maintenance_services(household_id,asset_id,serviced_on desc);
create index maintenance_services_actor_idx on public.maintenance_services(household_id,created_by);
create index maintenance_items_service_idx on public.maintenance_items(household_id,service_id);
alter table public.assets enable row level security;
alter table public.maintenance_services enable row level security;
alter table public.maintenance_items enable row level security;
revoke all on public.assets,public.maintenance_services,public.maintenance_items from public,anon,authenticated;
grant select on public.assets,public.maintenance_services,public.maintenance_items to authenticated;
create policy assets_read on public.assets for select to authenticated using(household_id in(select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy maintenance_services_read on public.maintenance_services for select to authenticated using(household_id in(select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy maintenance_items_read on public.maintenance_items for select to authenticated using(household_id in(select household_id from public.household_members where user_id=(select auth.uid()) and active));
create view public.maintenance_due with(security_invoker=true) as
select distinct on(s.household_id,s.asset_id,lower(trim(i.name))) s.household_id,s.asset_id,i.name,s.serviced_on,s.odometer_km,i.interval_days,i.interval_km,
 s.serviced_on+i.interval_days as next_due_on,s.odometer_km+i.interval_km as next_due_km
from public.maintenance_items i join public.maintenance_services s on s.household_id=i.household_id and s.id=i.service_id
order by s.household_id,s.asset_id,lower(trim(i.name)),s.serviced_on desc,s.created_at desc,i.id;
revoke all on public.maintenance_due from public,anon,authenticated;
grant select on public.maintenance_due to authenticated;

create function zaimu_private.create_uat_asset(p_household uuid,p_request uuid,p_name text,p_type text,p_km integer,p_road_tax date,p_insurance date,p_warranty date)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); r public.assets%rowtype;
begin
 if a is null or p_request is null or p_name is null or length(trim(p_name)) not between 1 and 120 or p_type is null or p_type not in ('car','motorcycle','air_conditioner','appliance','property','other') or p_km<0 or p_km>10000000 then raise exception 'Invalid asset' using errcode='22023'; end if;
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501';end if;
 perform 1 from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 select * into r from public.assets where household_id=p_household and id=p_request;
 if found then
 if r.name=trim(p_name) and r.asset_type=p_type and r.odometer_km is not distinct from p_km and r.road_tax_until is not distinct from p_road_tax and r.insurance_until is not distinct from p_insurance and r.warranty_until is not distinct from p_warranty and r.created_by=a then return r.id;end if;
 raise exception 'Request reused' using errcode='23505';end if;
 insert into public.assets(id,household_id,name,asset_type,odometer_km,road_tax_until,insurance_until,warranty_until,created_by) values(p_request,p_household,trim(p_name),p_type,p_km,p_road_tax,p_insurance,p_warranty,a) returning * into r;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,after_data) values(p_household,a,'asset',r.id,'create',to_jsonb(r));
 return r.id;
end $$;
revoke all on function zaimu_private.create_uat_asset(uuid,uuid,text,text,integer,date,date,date) from public,anon,authenticated;
grant execute on function zaimu_private.create_uat_asset(uuid,uuid,text,text,integer,date,date,date) to authenticated;
create function public.create_uat_asset(p_household uuid,p_request uuid,p_name text,p_type text,p_km integer,p_road_tax date,p_insurance date,p_warranty date) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.create_uat_asset(p_household,p_request,p_name,p_type,p_km,p_road_tax,p_insurance,p_warranty);
$$;
revoke all on function public.create_uat_asset(uuid,uuid,text,text,integer,date,date,date) from public,anon,authenticated;
grant execute on function public.create_uat_asset(uuid,uuid,text,text,integer,date,date,date) to authenticated;

create function zaimu_private.record_uat_service(p_household uuid,p_asset uuid,p_request uuid,p_date date,p_km integer,p_merchant text,p_items jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); r public.maintenance_services%rowtype; asset public.assets%rowtype; total bigint; item jsonb; canonical jsonb;
begin
 if a is null or p_request is null or p_date is null or p_date>(now() at time zone 'Asia/Kuala_Lumpur')::date or p_km<0 or p_km>10000000 or p_merchant is null or length(trim(p_merchant))>120 or p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'Invalid service' using errcode='22023';end if;
 if jsonb_array_length(p_items) not between 1 and 30 then raise exception 'Invalid item count' using errcode='22023';end if;
 for item in select value from jsonb_array_elements(p_items) loop
 if jsonb_typeof(item)<>'object' or coalesce(length(trim(item->>'name')),0) not between 1 and 120 or coalesce(item->>'quantity','') !~ '^[0-9]{1,4}$' or coalesce(item->>'amount_sen','') !~ '^[0-9]{1,10}$' or coalesce(item->>'interval_days','') !~ '^([0-9]{1,5})?$' or coalesce(item->>'interval_km','') !~ '^([0-9]{1,7})?$' then raise exception 'Invalid item' using errcode='22023';end if;
 if (item->>'quantity')::int not between 1 and 1000 or (item->>'amount_sen')::bigint>1000000000 or nullif(item->>'interval_days','')::int not between 1 and 36500 or nullif(item->>'interval_km','')::int not between 1 and 1000000 or (nullif(item->>'interval_km','') is not null and p_km is null) then raise exception 'Invalid item values' using errcode='22023';end if;
 end loop;
 if (select count(distinct lower(trim(value->>'name'))) from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then raise exception 'Duplicate service item name' using errcode='22023';end if;
 select sum((value->>'amount_sen')::bigint) into total from jsonb_array_elements(p_items);
 if total>1000000000 then raise exception 'Invoice too large' using errcode='22023';end if;
 select jsonb_agg(jsonb_build_object('name',trim(value->>'name'),'quantity',(value->>'quantity')::int,'amount_sen',(value->>'amount_sen')::bigint,'interval_days',nullif(value->>'interval_days','')::int,'interval_km',nullif(value->>'interval_km','')::int) order by lower(trim(value->>'name'))) into canonical from jsonb_array_elements(p_items);
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501';end if;
 perform 1 from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 select * into asset from public.assets where household_id=p_household and id=p_asset for update;
 if not found then raise exception 'Asset not found' using errcode='22023';end if;
 select * into r from public.maintenance_services where household_id=p_household and id=p_request;
 if found then
 if r.asset_id=p_asset and r.serviced_on=p_date and r.odometer_km is not distinct from p_km and r.merchant=trim(p_merchant) and r.created_by=a and canonical=(select jsonb_agg(jsonb_build_object('name',i.name,'quantity',i.quantity,'amount_sen',i.amount_sen,'interval_days',i.interval_days,'interval_km',i.interval_km) order by lower(trim(i.name))) from public.maintenance_items i where i.household_id=p_household and i.service_id=r.id) then return r.id;end if;
 raise exception 'Request reused' using errcode='23505';end if;
 insert into public.maintenance_services(id,household_id,asset_id,serviced_on,odometer_km,merchant,invoice_total_sen,created_by) values(p_request,p_household,p_asset,p_date,p_km,trim(p_merchant),total,a) returning * into r;
 insert into public.maintenance_items(household_id,service_id,name,quantity,amount_sen,interval_days,interval_km)
 select p_household,r.id,value->>'name',(value->>'quantity')::int,(value->>'amount_sen')::bigint,(value->>'interval_days')::int,(value->>'interval_km')::int from jsonb_array_elements(canonical);
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,after_data) values(p_household,a,'maintenance_service',r.id,'create',to_jsonb(r)||jsonb_build_object('items',canonical));
 return r.id;
end $$;
revoke all on function zaimu_private.record_uat_service(uuid,uuid,uuid,date,integer,text,jsonb) from public,anon,authenticated;
grant execute on function zaimu_private.record_uat_service(uuid,uuid,uuid,date,integer,text,jsonb) to authenticated;
create function public.record_uat_service(p_household uuid,p_asset uuid,p_request uuid,p_date date,p_km integer,p_merchant text,p_items jsonb) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.record_uat_service(p_household,p_asset,p_request,p_date,p_km,p_merchant,p_items);
$$;
revoke all on function public.record_uat_service(uuid,uuid,uuid,date,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.record_uat_service(uuid,uuid,uuid,date,integer,text,jsonb) to authenticated;
