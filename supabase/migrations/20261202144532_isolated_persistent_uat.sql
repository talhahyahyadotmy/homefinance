-- Persistent shared UAT household, isolated from the original household.
alter table public.households add column uat_parent_id uuid unique references public.households(id);
alter table public.households add column is_uat boolean generated always as (uat_parent_id is not null) stored;
alter table public.households add constraint uat_not_self check(uat_parent_id is distinct from id);

create function zaimu_private.open_uat_household(p_parent uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); s uuid; c uuid; b uuid; m date:=date_trunc('month',now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
 if a is null then raise exception 'Authentication required' using errcode='42501'; end if;
 perform 1 from public.households h where h.id=p_parent and not h.is_uat for update;
 if not found then raise exception 'Household unavailable' using errcode='42501'; end if;
 perform 1 from public.household_members x where x.household_id=p_parent and x.user_id=a and x.active for share;
 if not found then raise exception 'Household unavailable' using errcode='42501'; end if;
 select id into s from public.households where uat_parent_id=p_parent;
 if s is null then
  insert into public.households(name,uat_parent_id) values('Zaimu UAT Sandbox',p_parent) returning id into s;
  insert into public.categories(household_id,name) values(s,'UAT only') returning id into c;
  insert into public.commitments(household_id,category_id,name,frequency,amount_mode,expected_amount_sen,due_day,starts_on,auto_debit)
  values(s,c,'Komitmen A (UAT)','monthly','fixed',58000,1,m,true),(s,c,'Utiliti (UAT)','monthly','variable',12000,15,m,false);
  perform zaimu_private.generate_commitment_month(s,m);
  insert into public.funding_sources(household_id,name,owner_kind) values(s,'Joint funds (UAT)','joint');
 end if;
 -- Keep sandbox membership aligned with the approved real household.
 insert into public.household_members(household_id,user_id,role,active)
 select s,x.user_id,x.role,x.active from public.household_members x where x.household_id=p_parent
 on conflict(household_id,user_id) do update set role=excluded.role,active=excluded.active;
 insert into public.funding_sources(household_id,name,owner_kind,owner_user_id)
 select s,'Personal funds (UAT)','member',x.user_id from public.household_members x where x.household_id=s and x.active
 and not exists(select 1 from public.funding_sources f where f.household_id=s and f.owner_user_id=x.user_id);
 return s;
end $$;
revoke all on function zaimu_private.open_uat_household(uuid) from public,anon,authenticated;
grant execute on function zaimu_private.open_uat_household(uuid) to authenticated;
create function public.open_uat_household(p_parent uuid) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.open_uat_household(p_parent);
$$;
revoke all on function public.open_uat_household(uuid) from public,anon,authenticated;
grant execute on function public.open_uat_household(uuid) to authenticated;

create function zaimu_private.sync_uat_membership() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
  update public.household_members m set active=false from public.households h where h.uat_parent_id=old.household_id and m.household_id=h.id and m.user_id=old.user_id;
  return old;
 end if;
 if new.active is distinct from old.active or new.role is distinct from old.role then
  update public.household_members m set active=new.active,role=new.role from public.households h where h.uat_parent_id=new.household_id and m.household_id=h.id and m.user_id=new.user_id;
 end if;
 return new;
end $$;
revoke all on function zaimu_private.sync_uat_membership() from public,anon,authenticated;
create trigger sync_uat_membership after update of active,role or delete on public.household_members for each row execute function zaimu_private.sync_uat_membership();

-- During UAT, even the existing public payment API is restricted to sandbox only.
create or replace function public.record_payment(p_household_id uuid,p_instance_id uuid,p_request_id uuid,p_amount_sen bigint,p_occurred_on date,p_paid_by uuid,p_funding jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.households h where h.id=p_household_id and h.is_uat) then raise exception 'Only UAT payments enabled' using errcode='42501'; end if;
 return zaimu_private.record_payment(p_household_id,p_instance_id,p_request_id,p_amount_sen,p_occurred_on,p_paid_by,p_funding);
end $$;
revoke all on function public.record_payment(uuid,uuid,uuid,bigint,date,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.record_payment(uuid,uuid,uuid,bigint,date,uuid,jsonb) to authenticated;

create function zaimu_private.confirm_uat_bill(p_household uuid,p_instance uuid,p_amount_sen bigint) returns uuid
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); before_row public.commitment_instances%rowtype; after_row public.commitment_instances%rowtype;
begin
 if a is null or p_amount_sen is null or p_amount_sen<=0 or p_amount_sen>1000000000000 then raise exception 'Invalid amount' using errcode='22023'; end if;
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501'; end if;
 perform 1 from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found then raise exception 'Access denied' using errcode='42501'; end if;
 select * into before_row from public.commitment_instances where household_id=p_household and id=p_instance for update;
 if not found then raise exception 'Bill not found' using errcode='22023'; end if;
 if not before_row.is_estimate then
  if before_row.amount_sen=p_amount_sen then return p_instance; end if;
  raise exception 'Bill already confirmed' using errcode='22023';
 end if;
 if exists(select 1 from public.payment_allocations where household_id=p_household and commitment_instance_id=p_instance) then raise exception 'Bill has allocations' using errcode='22023'; end if;
 update public.commitment_instances set amount_sen=p_amount_sen,is_estimate=false where household_id=p_household and id=p_instance returning * into after_row;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,before_data,after_data) values(p_household,a,'commitment_instance',p_instance,'update',to_jsonb(before_row),to_jsonb(after_row));
 return p_instance;
end $$;
revoke all on function zaimu_private.confirm_uat_bill(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function zaimu_private.confirm_uat_bill(uuid,uuid,bigint) to authenticated;
create function public.confirm_uat_bill(p_household uuid,p_instance uuid,p_amount_sen bigint) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.confirm_uat_bill(p_household,p_instance,p_amount_sen);
$$;
revoke all on function public.confirm_uat_bill(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.confirm_uat_bill(uuid,uuid,bigint) to authenticated;
