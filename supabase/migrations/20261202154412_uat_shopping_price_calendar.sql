create table public.shopping_lists (
 id uuid primary key,household_id uuid not null references public.households(id),
 name text not null check(length(trim(name)) between 1 and 120),planned_on date not null,
 merchant text,transaction_id uuid,created_by uuid not null,created_at timestamptz not null default now(),
 unique(household_id,id),unique(household_id,transaction_id),
 foreign key(household_id,transaction_id) references public.transactions(household_id,id),
 foreign key(household_id,created_by) references public.household_members(household_id,user_id)
);
create table public.shopping_items (
 id uuid primary key,household_id uuid not null,list_id uuid not null,
 name text not null check(length(trim(name)) between 1 and 120),
 quantity numeric(12,3) not null check(quantity>0 and quantity<=1000000),
 unit text not null check(unit in ('unit','kg','g','l','ml')),
 estimated_sen bigint check(estimated_sen between 0 and 1000000000),
 actual_sen bigint check(actual_sen between 0 and 1000000000),
 checked boolean not null default false,created_at timestamptz not null default now(),
 foreign key(household_id,list_id) references public.shopping_lists(household_id,id)
);
create index shopping_lists_actor_idx on public.shopping_lists(household_id,created_by);
create index shopping_items_list_idx on public.shopping_items(household_id,list_id);
alter table public.shopping_lists enable row level security;
alter table public.shopping_items enable row level security;
revoke all on public.shopping_lists,public.shopping_items from public,anon,authenticated;
grant select on public.shopping_lists,public.shopping_items to authenticated;
create policy shopping_lists_read on public.shopping_lists for select to authenticated using(household_id in(select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy shopping_items_read on public.shopping_items for select to authenticated using(household_id in(select household_id from public.household_members where user_id=(select auth.uid()) and active));

-- Explicit operations under a shared household lock. Every mutation is audited.
create function zaimu_private.shopping_uat(p_household uuid,p_action text,p_list uuid,p_payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); l public.shopping_lists%rowtype; i public.shopping_items%rowtype; n public.shopping_items%rowtype; t public.transactions%rowtype;
 req uuid; nm text; dt date; q numeric; u text; est bigint; actual bigint; personal bigint; total bigint; own uuid; joint uuid; cat uuid; merchant_name text; before_data jsonb; after_data jsonb; entity uuid; entity_type text; audit_action text:='create';
begin
 if a is null or p_list is null or p_action is null or p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'Invalid request' using errcode='22023';end if;
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501';end if;
 perform 1 from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 select * into l from public.shopping_lists where household_id=p_household and id=p_list for update;
 if p_action='create_list' then
 nm:=trim(p_payload->>'name');dt:=(p_payload->>'date')::date;
 if nm is null or length(nm) not between 1 and 120 or dt is null then raise exception 'Invalid list' using errcode='22023';end if;
 if l.id is not null then
 if l.name=nm and l.planned_on=dt and l.created_by=a then return l.id;end if;
 raise exception 'Request reused' using errcode='23505';end if;
 insert into public.shopping_lists(id,household_id,name,planned_on,created_by) values(p_list,p_household,nm,dt,a) returning * into l;
 entity:=l.id;entity_type:='shopping_list';after_data:=to_jsonb(l);
 else
 if l.id is null then raise exception 'List missing' using errcode='22023';end if;
 if p_action='checkout' then
 req:=(p_payload->>'request')::uuid;dt:=(p_payload->>'date')::date;personal:=(p_payload->>'personal_sen')::bigint;merchant_name:=trim(p_payload->>'merchant');
 if req is null or dt is null or dt>(now() at time zone 'Asia/Kuala_Lumpur')::date or personal is null or personal<0 or merchant_name is null or length(merchant_name) not between 1 and 120 then raise exception 'Invalid checkout' using errcode='22023';end if;
 if l.transaction_id is not null then
 select * into t from public.transactions where household_id=p_household and id=l.transaction_id;
 if t.request_id=req and t.recorded_by=a and t.occurred_on=dt and l.merchant=merchant_name and t.deleted_at is null and coalesce((select sum(c.amount_sen) from public.contributions c join public.funding_sources f on f.household_id=c.household_id and f.id=c.funding_source_id where c.household_id=p_household and c.transaction_id=t.id and f.owner_kind='member' and f.owner_user_id=a),0)=personal then return t.id;end if;
 raise exception 'List already purchased' using errcode='23505';end if;
 if exists(select 1 from public.shopping_items where household_id=p_household and list_id=p_list and (not checked or actual_sen is null)) then raise exception 'Confirm all items and actual prices' using errcode='22023';end if;
 select coalesce(sum(actual_sen),0) into total from public.shopping_items where household_id=p_household and list_id=p_list;
 if total<=0 or total>1000000000 or personal>total then raise exception 'Invalid total' using errcode='22023';end if;
 select id into own from public.funding_sources where household_id=p_household and owner_kind='member' and owner_user_id=a and archived_at is null order by id limit 1;
 select id into joint from public.funding_sources where household_id=p_household and owner_kind='joint' and archived_at is null order by id limit 1;
 if (personal>0 and own is null) or (total>personal and joint is null) then raise exception 'Sync funding sources' using errcode='22023';end if;
 select id into cat from public.categories where household_id=p_household and name='UAT only' and archived_at is null;
 insert into public.transactions(household_id,category_id,recorded_by,paid_by,kind,amount_sen,occurred_on,description,request_id) values(p_household,cat,a,a,'expense',total,dt,'Shopping (UAT): '||l.name,req) returning * into t;
 if personal>0 then insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(p_household,t.id,own,personal);end if;
 if total>personal then insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(p_household,t.id,joint,total-personal);end if;
 before_data:=to_jsonb(l);
 update public.shopping_lists set transaction_id=t.id,merchant=merchant_name where household_id=p_household and id=p_list returning * into l;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,before_data,after_data) values(p_household,a,'shopping_list',p_list,'update',before_data,to_jsonb(l)),(p_household,a,'transaction',t.id,'create',null,to_jsonb(t)||jsonb_build_object('shopping_list_id',p_list));
 return t.id;
 end if;
 if l.transaction_id is not null then raise exception 'Purchased list immutable' using errcode='22023';end if;
 req:=(p_payload->>'item')::uuid;
 if req is null then raise exception 'Missing item' using errcode='22023';end if;
 select * into i from public.shopping_items where household_id=p_household and list_id=p_list and id=req for update;
 if p_action='add_item' then
 nm:=trim(p_payload->>'name');q:=(p_payload->>'quantity')::numeric;u:=p_payload->>'unit';est:=(p_payload->>'estimated_sen')::bigint;
 if nm is null or length(nm) not between 1 and 120 or q is null or q<=0 or q>1000000 or q<>round(q,3) or u is null or u not in ('unit','kg','g','l','ml') or est<0 or est>1000000000 then raise exception 'Invalid item' using errcode='22023';end if;
 if i.id is not null then
 if i.name=nm and i.quantity=q and i.unit=u and i.estimated_sen is not distinct from est then return i.id;end if;
 raise exception 'Item request reused' using errcode='23505';end if;
 if (select count(*) from public.shopping_items where household_id=p_household and list_id=p_list)>=100 then raise exception 'List item limit' using errcode='22023';end if;
 insert into public.shopping_items(id,household_id,list_id,name,quantity,unit,estimated_sen) values(req,p_household,p_list,nm,q,u,est) returning * into n;
 elsif p_action='check_item' then
 if i.id is null or jsonb_typeof(p_payload->'checked') is distinct from 'boolean' then raise exception 'Invalid item' using errcode='22023';end if;
 actual:=(p_payload->>'actual_sen')::bigint;
 if actual<0 or actual>1000000000 then raise exception 'Invalid price' using errcode='22023';end if;
 if i.checked=(p_payload->>'checked')::boolean and i.actual_sen is not distinct from actual then return i.id;end if;
 before_data:=to_jsonb(i);audit_action:='update';
 update public.shopping_items set checked=(p_payload->>'checked')::boolean,actual_sen=actual where household_id=p_household and list_id=p_list and id=req returning * into n;
 else raise exception 'Unknown action' using errcode='22023';end if;
 entity:=n.id;entity_type:='shopping_item';after_data:=to_jsonb(n);
 end if;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,before_data,after_data) values(p_household,a,entity_type,entity,audit_action,before_data,after_data);
 return entity;
end $$;
revoke all on function zaimu_private.shopping_uat(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function zaimu_private.shopping_uat(uuid,text,uuid,jsonb) to authenticated;
create function public.shopping_uat(p_household uuid,p_action text,p_list uuid,p_payload jsonb) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.shopping_uat(p_household,p_action,p_list,p_payload);
$$;
revoke all on function public.shopping_uat(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.shopping_uat(uuid,text,uuid,jsonb) to authenticated;

create view public.shopping_price_history with(security_invoker=true) as
select i.id,i.household_id,lower(trim(i.name)) as item_key,i.name,l.merchant,t.occurred_on,i.quantity,i.unit,i.actual_sen,
case when i.unit in ('g','kg') then 'kg' when i.unit in ('ml','l') then 'l' else 'unit' end as normalized_unit,
round(i.actual_sen/(case when i.unit in ('g','ml') then i.quantity/1000 else i.quantity end),4) as unit_price_sen
from public.shopping_items i join public.shopping_lists l on l.household_id=i.household_id and l.id=i.list_id
join public.transactions t on t.household_id=l.household_id and t.id=l.transaction_id and t.deleted_at is null;
revoke all on public.shopping_price_history from public,anon,authenticated;
grant select on public.shopping_price_history to authenticated;

create view public.financial_calendar with(security_invoker=true) as
select b.household_id,'bill:'||b.id::text as event_id,'bill'::text as event_type,c.name as title,b.due_on as due_on,b.outstanding_sen::numeric as amount_sen,b.is_estimate as is_estimate
from public.commitment_balances b join public.commitments c on c.household_id=b.household_id and c.id=b.commitment_id where b.outstanding_sen>0
union all
select s.household_id,'service:'||s.id::text,'unpaid_service',a.name||' · unpaid service',s.serviced_on,s.invoice_total_sen::numeric,false
from public.maintenance_services s join public.assets a on a.household_id=s.household_id and a.id=s.asset_id
where s.transaction_id is null and s.invoice_total_sen>0
union all
select d.household_id,'maintenance:'||d.asset_id::text||':'||lower(trim(d.name)),'maintenance',a.name||' · '||d.name,d.next_due_on,null::numeric,true
from public.maintenance_due d join public.assets a on a.household_id=d.household_id and a.id=d.asset_id where d.next_due_on is not null
union all
select a.household_id,'asset:'||a.id::text||':'||v.kind,v.kind,a.name||' · '||v.kind,v.dt,null::numeric,true
from public.assets a cross join lateral(values('road_tax',a.road_tax_until),('insurance',a.insurance_until),('warranty',a.warranty_until)) v(kind,dt) where v.dt is not null
union all
select l.household_id,'shop:'||l.id::text,'shopping',l.name,l.planned_on,
case when count(i.id)>0 and count(coalesce(i.actual_sen,i.estimated_sen))=count(i.id) then sum(coalesce(i.actual_sen,i.estimated_sen)) else null end::numeric,true
from public.shopping_lists l left join public.shopping_items i on i.household_id=l.household_id and i.list_id=l.id where l.transaction_id is null
group by l.household_id,l.id,l.name,l.planned_on;
revoke all on public.financial_calendar from public,anon,authenticated;
grant select on public.financial_calendar to authenticated;
