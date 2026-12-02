-- One fully settled service invoice creates exactly one expense transaction.
create function zaimu_private.pay_uat_service(p_household uuid,p_service uuid,p_request uuid,p_date date,p_personal bigint)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); r public.maintenance_services%rowtype; n public.maintenance_services%rowtype; t public.transactions%rowtype; own uuid; joint uuid; c uuid;
begin
 if a is null or p_request is null or p_date is null or p_date>(now() at time zone 'Asia/Kuala_Lumpur')::date or p_personal is null or p_personal<0 then raise exception 'Invalid payment' using errcode='22023';end if;
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501';end if;
 perform 1 from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 select * into r from public.maintenance_services where household_id=p_household and id=p_service for update;
 if not found or r.invoice_total_sen<=0 or p_personal>r.invoice_total_sen or p_date<r.serviced_on then raise exception 'Invalid service payment' using errcode='22023';end if;
 if r.transaction_id is not null then
 select * into t from public.transactions where household_id=p_household and id=r.transaction_id;
 if t.request_id=p_request and t.recorded_by=a and t.occurred_on=p_date and t.deleted_at is null and coalesce((select sum(x.amount_sen) from public.contributions x join public.funding_sources f on f.household_id=x.household_id and f.id=x.funding_source_id where x.household_id=p_household and x.transaction_id=t.id and f.owner_kind='member' and f.owner_user_id=a),0)=p_personal then return t.id;end if;
 raise exception 'Service already paid' using errcode='23505';end if;
 select id into own from public.funding_sources where household_id=p_household and owner_kind='member' and owner_user_id=a and archived_at is null order by id limit 1;
 select id into joint from public.funding_sources where household_id=p_household and owner_kind='joint' and archived_at is null order by id limit 1;
 if (p_personal>0 and own is null) or (r.invoice_total_sen>p_personal and joint is null) then raise exception 'Sync funding sources' using errcode='22023';end if;
 select id into c from public.categories where household_id=p_household and name='UAT only' and archived_at is null;
 insert into public.transactions(household_id,category_id,recorded_by,paid_by,kind,amount_sen,occurred_on,description,request_id)
 values(p_household,c,a,a,'expense',r.invoice_total_sen,p_date,'Maintenance (UAT): '||r.merchant,p_request) returning * into t;
 if p_personal>0 then insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(p_household,t.id,own,p_personal);end if;
 if r.invoice_total_sen>p_personal then insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(p_household,t.id,joint,r.invoice_total_sen-p_personal);end if;
 update public.maintenance_services set transaction_id=t.id where household_id=p_household and id=r.id returning * into n;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,before_data,after_data) values(p_household,a,'maintenance_service',r.id,'update',to_jsonb(r),to_jsonb(n)),(p_household,a,'transaction',t.id,'create',null,to_jsonb(t)||jsonb_build_object('service_id',r.id));
 return t.id;
end $$;
revoke all on function zaimu_private.pay_uat_service(uuid,uuid,uuid,date,bigint) from public,anon,authenticated;
grant execute on function zaimu_private.pay_uat_service(uuid,uuid,uuid,date,bigint) to authenticated;
create function public.pay_uat_service(p_household uuid,p_service uuid,p_request uuid,p_date date,p_personal bigint) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.pay_uat_service(p_household,p_service,p_request,p_date,p_personal);
$$;
revoke all on function public.pay_uat_service(uuid,uuid,uuid,date,bigint) from public,anon,authenticated;
grant execute on function public.pay_uat_service(uuid,uuid,uuid,date,bigint) to authenticated;
