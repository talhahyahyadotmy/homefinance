create function zaimu_private.manage_uat_payment(p_household uuid,p_transaction uuid,p_action text)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); r text; oldrow public.transactions%rowtype; newrow public.transactions%rowtype;
begin
 if a is null or p_action is null or p_action not in ('soft_delete','restore') then raise exception 'Invalid action' using errcode='22023'; end if;
 perform 1 from public.households h where h.id=p_household and h.is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501'; end if;
 select m.role into r from public.household_members m where m.household_id=p_household and m.user_id=a and m.active for share;
 if not found or (p_action='restore' and r<>'admin') then raise exception 'Access denied' using errcode='42501'; end if;
 select * into oldrow from public.transactions t where t.household_id=p_household and t.id=p_transaction and t.kind='commitment_payment' for update;
 if not found then raise exception 'Payment not found' using errcode='22023'; end if;
 if p_action='soft_delete' then
  if oldrow.deleted_at is not null then return p_transaction; end if;
  update public.transactions set deleted_at=now(),deleted_by=a where household_id=p_household and id=p_transaction returning * into newrow;
 else
  if oldrow.deleted_at is null then return p_transaction; end if;
  if oldrow.deleted_at<=now()-interval '14 days' then raise exception 'Restore period expired' using errcode='22023'; end if;
  if (select coalesce(sum(amount_sen),0) from public.payment_allocations where household_id=p_household and transaction_id=p_transaction)<>oldrow.amount_sen or
     (select coalesce(sum(amount_sen),0) from public.contributions where household_id=p_household and transaction_id=p_transaction)<>oldrow.amount_sen then raise exception 'Invalid allocations' using errcode='22023'; end if;
  if exists(select 1 from public.payment_allocations x join public.commitment_balances b on b.household_id=x.household_id and b.id=x.commitment_instance_id where x.household_id=p_household and x.transaction_id=p_transaction and (b.is_estimate or x.amount_sen>b.outstanding_sen)) then raise exception 'Restore would exceed outstanding balance' using errcode='22023'; end if;
  update public.transactions set deleted_at=null,deleted_by=null where household_id=p_household and id=p_transaction returning * into newrow;
 end if;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,before_data,after_data)
 values(p_household,a,'transaction',p_transaction,p_action,to_jsonb(oldrow),to_jsonb(newrow));
 return p_transaction;
end $$;
revoke all on function zaimu_private.manage_uat_payment(uuid,uuid,text) from public,anon,authenticated;
grant execute on function zaimu_private.manage_uat_payment(uuid,uuid,text) to authenticated;
create function public.manage_uat_payment(p_household uuid,p_transaction uuid,p_action text) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.manage_uat_payment(p_household,p_transaction,p_action);
$$;
revoke all on function public.manage_uat_payment(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.manage_uat_payment(uuid,uuid,text) to authenticated;

create function zaimu_private.create_uat_commitment(p_household uuid,p_request uuid,p_name text,p_amount_sen bigint,p_due date,p_frequency text,p_variable boolean,p_debit boolean,p_priority smallint)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); c uuid; oldrow public.commitments%rowtype; newrow public.commitments%rowtype; inst public.commitment_instances%rowtype; today date:=(now() at time zone 'Asia/Kuala_Lumpur')::date; mode text;
begin
 if a is null or p_request is null or p_name is null or length(trim(p_name)) not between 1 and 120 or p_amount_sen is null or p_amount_sen<=0 or p_amount_sen>1000000000 or p_due is null or p_due<date_trunc('month',today)::date or p_due>today+365 or p_frequency is null or p_frequency not in ('monthly','one_off') or p_variable is null or p_debit is null or p_priority is null or p_priority not between 1 and 4 then raise exception 'Invalid commitment' using errcode='22023';end if;
 mode:=case when p_variable then 'variable' else 'fixed' end;
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501';end if;
 perform 1 from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 select * into oldrow from public.commitments where household_id=p_household and id=p_request;
 if found then
  if oldrow.name=trim(p_name) and oldrow.expected_amount_sen=p_amount_sen and oldrow.starts_on=p_due and oldrow.frequency=p_frequency and oldrow.amount_mode=mode and oldrow.auto_debit=p_debit and oldrow.priority=p_priority then return p_request;end if;
  raise exception 'Request already used' using errcode='23505';
 end if;
 select id into c from public.categories where household_id=p_household and archived_at is null and name='UAT only';
 if c is null then raise exception 'Sandbox category missing' using errcode='22023';end if;
 insert into public.commitments(id,household_id,category_id,name,frequency,amount_mode,expected_amount_sen,due_day,starts_on,auto_debit,priority)
 values(p_request,p_household,c,trim(p_name),p_frequency,mode,p_amount_sen,extract(day from p_due)::smallint,p_due,p_debit,p_priority) returning * into newrow;
 insert into public.commitment_instances(household_id,commitment_id,period_start,due_on,amount_sen,is_estimate,expected_debit)
 values(p_household,p_request,date_trunc('month',p_due)::date,p_due,p_amount_sen,p_variable,p_debit) returning * into inst;
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,after_data)
 values(p_household,a,'commitment',p_request,'create',to_jsonb(newrow)),(p_household,a,'commitment_instance',inst.id,'create',to_jsonb(inst));
 return p_request;
end $$;
revoke all on function zaimu_private.create_uat_commitment(uuid,uuid,text,bigint,date,text,boolean,boolean,smallint) from public,anon,authenticated;
grant execute on function zaimu_private.create_uat_commitment(uuid,uuid,text,bigint,date,text,boolean,boolean,smallint) to authenticated;
create function public.create_uat_commitment(p_household uuid,p_request uuid,p_name text,p_amount_sen bigint,p_due date,p_frequency text,p_variable boolean,p_debit boolean,p_priority smallint) returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.create_uat_commitment(p_household,p_request,p_name,p_amount_sen,p_due,p_frequency,p_variable,p_debit,p_priority);
$$;
revoke all on function public.create_uat_commitment(uuid,uuid,text,bigint,date,text,boolean,boolean,smallint) from public,anon,authenticated;
grant execute on function public.create_uat_commitment(uuid,uuid,text,bigint,date,text,boolean,boolean,smallint) to authenticated;
