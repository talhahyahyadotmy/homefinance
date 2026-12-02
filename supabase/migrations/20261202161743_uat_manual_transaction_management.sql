-- Restrict the private payment function to UAT as well as its public wrapper.
do $migration$
declare def text;
begin
 select pg_get_functiondef('zaimu_private.record_payment(uuid,uuid,uuid,bigint,date,uuid,jsonb)'::regprocedure) into def;
 if position('where h.id=p_household_id for update;' in def)=0 then raise exception 'Unexpected payment definition';end if;
 def:=replace(def,'where h.id=p_household_id for update;','where h.id=p_household_id and h.is_uat for update;
 if not found then raise exception ''UAT only'' using errcode=''42501'';end if;');
 execute def;
end $migration$;
alter table public.transactions add column revision bigint not null default 0;
create function zaimu_private.manual_uat_transaction(p_household uuid,p_id uuid,p_action text,p_payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); r text; oldrow public.transactions%rowtype; newrow public.transactions%rowtype; nm text; k text; dt date; amt bigint; personal bigint; own uuid; joint uuid; cat uuid; rev bigint; d public.debt_settlements%rowtype; remaining numeric; linked boolean; before_funds jsonb; after_funds jsonb;
begin
 if a is null or p_id is null or p_action is null or p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'Invalid request' using errcode='22023';end if;
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501';end if;
 select role into r from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found or (p_action='restore' and r<>'admin') then raise exception 'Access denied' using errcode='42501';end if;
 if p_action='create' then
 select * into oldrow from public.transactions where household_id=p_household and request_id=p_id for update;
 else
 select * into oldrow from public.transactions where household_id=p_household and id=p_id for update;
 if not found then raise exception 'Transaction missing' using errcode='22023';end if;
 end if;
 if p_action in ('create','edit') then
 nm:=trim(p_payload->>'description');k:=p_payload->>'kind';dt:=(p_payload->>'date')::date;amt:=(p_payload->>'amount_sen')::bigint;personal:=(p_payload->>'personal_sen')::bigint;
 if nm is null or length(nm) not between 1 and 240 or k is null or k not in ('expense','income') or dt is null or dt>(now() at time zone 'Asia/Kuala_Lumpur')::date or amt is null or amt not between 1 and 1000000000 or personal is null or personal<0 or personal>amt or (k='income' and personal<>0) then raise exception 'Invalid manual transaction' using errcode='22023';end if;
 if k='expense' then
 select id into own from public.funding_sources where household_id=p_household and owner_kind='member' and owner_user_id=a and archived_at is null order by id limit 1;
 select id into joint from public.funding_sources where household_id=p_household and owner_kind='joint' and archived_at is null order by id limit 1;
 if (personal>0 and own is null) or (amt>personal and joint is null) then raise exception 'Sync funding' using errcode='22023';end if;
 end if;
 select id into cat from public.categories where household_id=p_household and name='UAT only' and archived_at is null;
 end if;
 if oldrow.id is not null then
 linked:=exists(select 1 from public.maintenance_services where household_id=p_household and transaction_id=oldrow.id) or exists(select 1 from public.shopping_lists where household_id=p_household and transaction_id=oldrow.id) or exists(select 1 from public.payment_allocations where household_id=p_household and transaction_id=oldrow.id) or exists(select 1 from public.debt_settlements where household_id=p_household and transaction_id=oldrow.id);
 select coalesce(jsonb_object_agg(funding_source_id::text,amount_sen),'{}'::jsonb) into before_funds from public.contributions where household_id=p_household and transaction_id=oldrow.id;
 end if;
 if p_action='create' then
 if oldrow.id is not null then
 if not linked and oldrow.deleted_at is null and oldrow.recorded_by=a and oldrow.description=nm and oldrow.kind=k and oldrow.occurred_on=dt and oldrow.amount_sen=amt and coalesce((before_funds->>own::text)::bigint,0)=personal and coalesce((before_funds->>joint::text)::bigint,0)=(case when k='expense' then amt-personal else 0 end) then return oldrow.id;end if;
 raise exception 'Request reused' using errcode='23505';end if;
 insert into public.transactions(household_id,category_id,recorded_by,paid_by,kind,amount_sen,occurred_on,description,request_id)
 values(p_household,cat,a,case when k='expense' then a else null end,k,amt,dt,nm,p_id) returning * into newrow;
 elsif p_action='edit' then
 rev:=(p_payload->>'revision')::bigint;
 if linked or oldrow.kind not in ('expense','income') or oldrow.kind<>k or oldrow.deleted_at is not null or oldrow.recorded_by<>a or rev is distinct from oldrow.revision then raise exception 'Edit unavailable or stale' using errcode='22023';end if;
 update public.transactions set description=nm,amount_sen=amt,occurred_on=dt,revision=revision+1 where household_id=p_household and id=p_id returning * into newrow;
 delete from public.contributions where household_id=p_household and transaction_id=p_id;
 elsif p_action in ('soft_delete','restore') then
 if oldrow.kind='commitment_payment' then return zaimu_private.manage_uat_payment(p_household,p_id,p_action);end if;
 if exists(select 1 from public.maintenance_services where household_id=p_household and transaction_id=p_id) or exists(select 1 from public.shopping_lists where household_id=p_household and transaction_id=p_id) or exists(select 1 from public.payment_allocations where household_id=p_household and transaction_id=p_id) then raise exception 'Linked record must be managed through its module' using errcode='22023';end if;
 if oldrow.kind not in ('expense','income','debt_repayment','receivable_collection') then raise exception 'Unsupported kind' using errcode='22023';end if;
 if p_action='soft_delete' then
 if oldrow.deleted_at is not null then return p_id;end if;
 update public.transactions set deleted_at=now(),deleted_by=a,revision=revision+1 where household_id=p_household and id=p_id returning * into newrow;
 else
 if oldrow.deleted_at is null then return p_id;end if;
 if oldrow.deleted_at<=now()-interval '14 days' then raise exception 'Restore expired' using errcode='22023';end if;
 if oldrow.kind in ('debt_repayment','receivable_collection') then
 select * into d from public.debt_settlements where household_id=p_household and transaction_id=p_id;
 if not found or d.principal_sen+d.interest_sen<>oldrow.amount_sen then raise exception 'Invalid debt allocation' using errcode='22023';end if;
 select remaining_principal_sen into remaining from public.debt_balances where household_id=p_household and id=d.debt_id;
 if remaining is null or d.principal_sen>remaining then raise exception 'Restore exceeds debt principal' using errcode='22023';end if;
 end if;
 if oldrow.kind in ('expense','debt_repayment') and (select coalesce(sum(amount_sen),0) from public.contributions where household_id=p_household and transaction_id=p_id)<>oldrow.amount_sen then raise exception 'Invalid funding' using errcode='22023';end if;
 update public.transactions set deleted_at=null,deleted_by=null,revision=revision+1 where household_id=p_household and id=p_id returning * into newrow;
 end if;
 else raise exception 'Unknown action' using errcode='22023';end if;
 if p_action in ('create','edit') and k='expense' then
 if personal>0 then insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(p_household,newrow.id,own,personal);end if;
 if amt>personal then insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(p_household,newrow.id,joint,amt-personal);end if;
 end if;
 select coalesce(jsonb_object_agg(funding_source_id::text,amount_sen),'{}'::jsonb) into after_funds from public.contributions where household_id=p_household and transaction_id=newrow.id;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,before_data,after_data)
 values(p_household,a,'transaction',newrow.id,case when p_action='edit' then 'update' else p_action end,case when oldrow.id is null then null else to_jsonb(oldrow)||jsonb_build_object('funding',before_funds) end,to_jsonb(newrow)||jsonb_build_object('funding',after_funds));
 return newrow.id;
end $$;
revoke all on function zaimu_private.manual_uat_transaction(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function zaimu_private.manual_uat_transaction(uuid,uuid,text,jsonb) to authenticated;
create function public.manual_uat_transaction(p_household uuid,p_id uuid,p_action text,p_payload jsonb) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.manual_uat_transaction(p_household,p_id,p_action,p_payload);
$$;
revoke all on function public.manual_uat_transaction(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.manual_uat_transaction(uuid,uuid,text,jsonb) to authenticated;
create view public.uat_transaction_manager with(security_invoker=true) as
select t.*,
exists(select 1 from public.maintenance_services s where s.household_id=t.household_id and s.transaction_id=t.id) or exists(select 1 from public.shopping_lists s where s.household_id=t.household_id and s.transaction_id=t.id) as protected_link,
coalesce((select sum(c.amount_sen) from public.contributions c join public.funding_sources f on f.household_id=c.household_id and f.id=c.funding_source_id where c.household_id=t.household_id and c.transaction_id=t.id and f.owner_kind='member' and f.owner_user_id=t.recorded_by),0) as personal_sen
from public.transactions t join public.households h on h.id=t.household_id and h.is_uat;
revoke all on public.uat_transaction_manager from public,anon,authenticated;
grant select on public.uat_transaction_manager to authenticated;