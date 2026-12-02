-- Atomic single-commitment payment. No direct client table writes.
create schema if not exists zaimu_private;
revoke all on schema zaimu_private from public,anon,authenticated;
grant usage on schema zaimu_private to authenticated;

create function zaimu_private.record_payment(
 p_household_id uuid, p_instance_id uuid, p_request_id uuid,
 p_amount_sen bigint, p_occurred_on date, p_paid_by uuid, p_funding jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
 v_actor uuid := auth.uid();
 v_instance public.commitment_instances%rowtype;
 v_existing public.transactions%rowtype;
 v_id uuid;
 v_paid numeric;
 v_split numeric;
 v_key text;
 v_value text;
 v_expected jsonb;
begin
 if v_actor is null or p_household_id is null or p_instance_id is null or p_request_id is null or p_paid_by is null or p_occurred_on is null or p_amount_sen is null or p_amount_sen<=0 or p_amount_sen>1000000000000 then
   raise exception 'Invalid payment parameters' using errcode='22023';
 end if;
 if not exists(select 1 from public.household_members m where m.household_id=p_household_id and m.user_id=v_actor and m.active) then
   raise exception 'Household access denied' using errcode='42501';
 end if;
 -- Lock household first to serialize retries and concurrent payment writes.
 perform 1 from public.households h where h.id=p_household_id for update;
 perform 1 from public.household_members m where m.household_id=p_household_id and m.user_id=v_actor and m.active for share;
 if not found then raise exception 'Household access denied' using errcode='42501'; end if;
 if p_funding is null or jsonb_typeof(p_funding)<>'object' or p_funding='{}'::jsonb then
   raise exception 'Funding splits required' using errcode='22023';
 end if;
 if (select count(*) from jsonb_each(p_funding))>50 then raise exception 'Too many funding splits' using errcode='22023'; end if;
 v_split:=0;
 for v_key,v_value in select key,value from jsonb_each_text(p_funding) loop
   if v_key is null or v_key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or v_value is null or v_value !~ '^[1-9][0-9]{0,12}$' or jsonb_typeof(p_funding->v_key)<>'number' then
     raise exception 'Invalid funding split' using errcode='22023';
   end if;
   v_split:=v_split+v_value::numeric;
 end loop;
 if v_split<>p_amount_sen then raise exception 'Funding total must equal payment' using errcode='22023'; end if;
 select * into v_existing from public.transactions t where t.household_id=p_household_id and t.request_id=p_request_id;
 if found then
   select coalesce(jsonb_object_agg(c.funding_source_id::text,c.amount_sen),'{}'::jsonb) into v_expected from public.contributions c where c.household_id=p_household_id and c.transaction_id=v_existing.id;
   if v_existing.recorded_by=v_actor and v_existing.kind='commitment_payment' and v_existing.deleted_at is null and v_existing.amount_sen=p_amount_sen and v_existing.occurred_on=p_occurred_on and v_existing.paid_by=p_paid_by and v_expected=p_funding
      and (select count(*) from public.payment_allocations a where a.household_id=p_household_id and a.transaction_id=v_existing.id)=1
      and exists(select 1 from public.payment_allocations a where a.household_id=p_household_id and a.transaction_id=v_existing.id and a.commitment_instance_id=p_instance_id and a.amount_sen=p_amount_sen) then return v_existing.id; end if;
   raise exception 'Request ID already used with different payment' using errcode='23505';
 end if;
 perform 1 from public.household_members m where m.household_id=p_household_id and m.user_id=p_paid_by and m.active for share;
 if not found then raise exception 'Payer must be active household member' using errcode='42501'; end if;
 select * into v_instance from public.commitment_instances i where i.household_id=p_household_id and i.id=p_instance_id for update;
 if not found then raise exception 'Commitment not found' using errcode='22023'; end if;
 if v_instance.is_estimate then raise exception 'Confirm actual bill amount before payment' using errcode='22023'; end if;
 if p_occurred_on>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'Payment date cannot be in the future' using errcode='22023'; end if;
 for v_key in select key from jsonb_each(p_funding) order by key loop
   perform 1 from public.funding_sources f where f.household_id=p_household_id and f.id=v_key::uuid and f.archived_at is null for share;
   if not found then raise exception 'Invalid household funding source' using errcode='42501'; end if;
 end loop;
 select coalesce(sum(a.amount_sen),0) into v_paid from public.payment_allocations a join public.transactions t on t.household_id=a.household_id and t.id=a.transaction_id where a.household_id=p_household_id and a.commitment_instance_id=p_instance_id and t.deleted_at is null and t.kind in ('expense','commitment_payment','debt_repayment');
 if v_paid+p_amount_sen>v_instance.amount_sen then raise exception 'Payment exceeds outstanding balance' using errcode='22023'; end if;
 insert into public.transactions(household_id,category_id,recorded_by,paid_by,kind,amount_sen,occurred_on,description,request_id)
 select p_household_id,c.category_id,v_actor,p_paid_by,'commitment_payment',p_amount_sen,p_occurred_on,c.name,p_request_id from public.commitments c where c.household_id=p_household_id and c.id=v_instance.commitment_id returning id into v_id;
 insert into public.payment_allocations(household_id,transaction_id,commitment_instance_id,amount_sen) values(p_household_id,v_id,p_instance_id,p_amount_sen);
 insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) select p_household_id,v_id,key::uuid,value::bigint from jsonb_each_text(p_funding);
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,after_data)
 select p_household_id,v_actor,'transaction',v_id,'create',jsonb_build_object('transaction',to_jsonb(t),'commitment_instance_id',p_instance_id,'funding',p_funding) from public.transactions t where t.id=v_id;
 return v_id;
end $$;
revoke all on function zaimu_private.record_payment(uuid,uuid,uuid,bigint,date,uuid,jsonb) from public,anon,authenticated;
grant execute on function zaimu_private.record_payment(uuid,uuid,uuid,bigint,date,uuid,jsonb) to authenticated;
create function public.record_payment(p_household_id uuid,p_instance_id uuid,p_request_id uuid,p_amount_sen bigint,p_occurred_on date,p_paid_by uuid,p_funding jsonb)
returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.record_payment(p_household_id,p_instance_id,p_request_id,p_amount_sen,p_occurred_on,p_paid_by,p_funding);
$$;
revoke all on function public.record_payment(uuid,uuid,uuid,bigint,date,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.record_payment(uuid,uuid,uuid,bigint,date,uuid,jsonb) to authenticated;
