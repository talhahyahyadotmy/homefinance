-- Opening debt balances and subsequent settlements. Sandbox-only writes.
create table public.debt_accounts (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id),
 name text not null check(length(trim(name)) between 1 and 120),
 direction text not null check(direction in ('payable','receivable')),
 opening_principal_sen bigint not null check(opening_principal_sen between 1 and 1000000000000),
 opening_on date not null,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 unique(household_id,id),
 foreign key(household_id,created_by) references public.household_members(household_id,user_id)
);
create table public.debt_settlements (
 household_id uuid not null,
 debt_id uuid not null,
 transaction_id uuid not null,
 principal_sen bigint not null check(principal_sen>=0),
 interest_sen bigint not null check(interest_sen>=0),
 check(principal_sen+interest_sen>0),
 primary key(household_id,transaction_id),
 foreign key(household_id,debt_id) references public.debt_accounts(household_id,id),
 foreign key(household_id,transaction_id) references public.transactions(household_id,id)
);
create index debt_accounts_member_idx on public.debt_accounts(household_id,created_by);
create index debt_settlements_debt_idx on public.debt_settlements(household_id,debt_id);
alter table public.debt_accounts enable row level security;
alter table public.debt_settlements enable row level security;
revoke all on public.debt_accounts,public.debt_settlements from public,anon,authenticated;
grant select on public.debt_accounts,public.debt_settlements to authenticated;
create policy debt_accounts_read on public.debt_accounts for select to authenticated using(household_id in(select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy debt_settlements_read on public.debt_settlements for select to authenticated using(household_id in(select household_id from public.household_members where user_id=(select auth.uid()) and active));
create view public.debt_balances with(security_invoker=true) as
select d.id,d.household_id,d.name,d.direction,d.opening_on,d.opening_principal_sen,
coalesce(s.principal_sen,0) as settled_principal_sen,
d.opening_principal_sen-coalesce(s.principal_sen,0) as remaining_principal_sen,
coalesce(s.interest_sen,0) as interest_sen
from public.debt_accounts d left join lateral (
 select sum(x.principal_sen) principal_sen,sum(x.interest_sen) interest_sen from public.debt_settlements x
 join public.transactions t on t.household_id=x.household_id and t.id=x.transaction_id and t.deleted_at is null
 where x.household_id=d.household_id and x.debt_id=d.id
) s on true;
revoke all on public.debt_balances from public,anon,authenticated;
grant select on public.debt_balances to authenticated;

create function zaimu_private.create_uat_debt(p_household uuid,p_request uuid,p_name text,p_direction text,p_principal bigint,p_opening date)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); d public.debt_accounts%rowtype;
begin
 if a is null or p_request is null or p_name is null or length(trim(p_name)) not between 1 and 120 or p_direction is null or p_direction not in ('payable','receivable') or p_principal is null or p_principal not between 1 and 1000000000000 or p_opening is null or p_opening>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Invalid opening debt' using errcode='22023';end if;
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501';end if;
 perform 1 from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 select * into d from public.debt_accounts where household_id=p_household and id=p_request;
 if found then
 if d.name=trim(p_name) and d.direction=p_direction and d.opening_principal_sen=p_principal and d.opening_on=p_opening and d.created_by=a then return d.id;end if;
 raise exception 'Request reused' using errcode='23505';
 end if;
 insert into public.debt_accounts(id,household_id,name,direction,opening_principal_sen,opening_on,created_by) values(p_request,p_household,trim(p_name),p_direction,p_principal,p_opening,a) returning * into d;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,after_data) values(p_household,a,'debt_account',d.id,'create',to_jsonb(d));
 return d.id;
end $$;
revoke all on function zaimu_private.create_uat_debt(uuid,uuid,text,text,bigint,date) from public,anon,authenticated;
grant execute on function zaimu_private.create_uat_debt(uuid,uuid,text,text,bigint,date) to authenticated;
create function public.create_uat_debt(p_household uuid,p_request uuid,p_name text,p_direction text,p_principal bigint,p_opening date) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.create_uat_debt(p_household,p_request,p_name,p_direction,p_principal,p_opening);
$$;
revoke all on function public.create_uat_debt(uuid,uuid,text,text,bigint,date) from public,anon,authenticated;
grant execute on function public.create_uat_debt(uuid,uuid,text,text,bigint,date) to authenticated;

create function zaimu_private.settle_uat_debt(p_household uuid,p_debt uuid,p_request uuid,p_principal bigint,p_interest bigint,p_date date,p_personal bigint)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); d public.debt_accounts%rowtype; t public.transactions%rowtype; x public.debt_settlements%rowtype; balance numeric; total bigint; own uuid; joint uuid; k text;
begin
 if a is null or p_request is null or p_principal is null or p_interest is null or p_personal is null or p_principal not between 0 and 1000000000000 or p_interest not between 0 and 1000000000000 or p_date is null or p_date>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Invalid settlement' using errcode='22023';end if;
 total:=p_principal+p_interest;
 if total<=0 or p_personal<0 or p_personal>total then raise exception 'Invalid split' using errcode='22023';end if;
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501';end if;
 perform 1 from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 select * into d from public.debt_accounts where household_id=p_household and id=p_debt for update;
 if not found or p_date<d.opening_on then raise exception 'Debt unavailable or date before opening' using errcode='22023';end if;
 if d.direction='receivable' and (p_interest<>0 or p_personal<>0) then raise exception 'Receivable principal only' using errcode='22023';end if;
 k:=case when d.direction='payable' then 'debt_repayment' else 'receivable_collection' end;
 select * into t from public.transactions where household_id=p_household and request_id=p_request;
 if found then
 select * into x from public.debt_settlements where household_id=p_household and transaction_id=t.id;
 if found and x.debt_id=p_debt and x.principal_sen=p_principal and x.interest_sen=p_interest and t.recorded_by=a and t.occurred_on=p_date and t.kind=k and t.deleted_at is null and
 coalesce((select sum(c.amount_sen) from public.contributions c join public.funding_sources f on f.household_id=c.household_id and f.id=c.funding_source_id where c.household_id=p_household and c.transaction_id=t.id and f.owner_user_id=a and f.owner_kind='member'),0)=p_personal then return t.id;end if;
 raise exception 'Request reused' using errcode='23505';
 end if;
 select remaining_principal_sen into balance from public.debt_balances where household_id=p_household and id=p_debt;
 if p_principal>balance then raise exception 'Principal exceeds balance' using errcode='22023';end if;
 if d.direction='payable' then
 select id into own from public.funding_sources where household_id=p_household and owner_kind='member' and owner_user_id=a and archived_at is null order by id limit 1;
 select id into joint from public.funding_sources where household_id=p_household and owner_kind='joint' and archived_at is null order by id limit 1;
 if (p_personal>0 and own is null) or (total>p_personal and joint is null) then raise exception 'Sync funding sources' using errcode='22023';end if;
 end if;
 insert into public.transactions(household_id,recorded_by,paid_by,kind,amount_sen,occurred_on,description,request_id)
 values(p_household,a,case when d.direction='payable' then a else null end,k,total,p_date,d.name,p_request) returning * into t;
 insert into public.debt_settlements(household_id,debt_id,transaction_id,principal_sen,interest_sen) values(p_household,d.id,t.id,p_principal,p_interest);
 if d.direction='payable' then
 if p_personal>0 then insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(p_household,t.id,own,p_personal);end if;
 if total>p_personal then insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(p_household,t.id,joint,total-p_personal);end if;
 end if;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,after_data) values(p_household,a,'transaction',t.id,'create',to_jsonb(t)||jsonb_build_object('debt_id',d.id,'principal_sen',p_principal,'interest_sen',p_interest,'personal_sen',p_personal));
 return t.id;
end $$;
revoke all on function zaimu_private.settle_uat_debt(uuid,uuid,uuid,bigint,bigint,date,bigint) from public,anon,authenticated;
grant execute on function zaimu_private.settle_uat_debt(uuid,uuid,uuid,bigint,bigint,date,bigint) to authenticated;
create function public.settle_uat_debt(p_household uuid,p_debt uuid,p_request uuid,p_principal bigint,p_interest bigint,p_date date,p_personal bigint) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.settle_uat_debt(p_household,p_debt,p_request,p_principal,p_interest,p_date,p_personal);
$$;
revoke all on function public.settle_uat_debt(uuid,uuid,uuid,bigint,bigint,date,bigint) from public,anon,authenticated;
grant execute on function public.settle_uat_debt(uuid,uuid,uuid,bigint,bigint,date,bigint) to authenticated;
