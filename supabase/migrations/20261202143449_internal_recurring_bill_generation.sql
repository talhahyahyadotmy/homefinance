-- Internal generation helper, not exposed to browser until write/recovery gates are complete.
create function zaimu_private.generate_commitment_month(p_household uuid,p_month date)
returns integer language plpgsql security invoker set search_path='' as $$
declare v_count integer;
begin
 if p_household is null or p_month is null or extract(day from p_month)<>1 then
 raise exception 'Month must start on day 1' using errcode='22023'; end if;
 perform 1 from public.households where id=p_household for update;
 if not found then raise exception 'Household not found' using errcode='22023'; end if;
 with scheduled as (
 select c.*, (extract(year from age(p_month,date_trunc('month',c.starts_on)::date))*12+extract(month from age(p_month,date_trunc('month',c.starts_on)::date)))::int as month_offset,
 (p_month + (least(coalesce(c.due_day,extract(day from c.starts_on)::int),extract(day from (p_month+interval '1 month - 1 day'))::int)-1))::date as due_date
 from public.commitments c where c.household_id=p_household and c.archived_at is null and c.starts_on<(p_month+interval '1 month')::date
 ), eligible as (
 select s.* from scheduled s where s.due_date>=s.starts_on and (s.ends_on is null or s.due_date<=s.ends_on)
 and (s.frequency='monthly' or (s.frequency='installment' and s.ends_on is not null) or (s.frequency='annual' and s.month_offset%12=0) or (s.frequency='half_yearly' and s.month_offset%6=0) or (s.frequency='one_off' and s.month_offset=0))
 ), inserted as (
 insert into public.commitment_instances(household_id,commitment_id,period_start,due_on,amount_sen,is_estimate,expected_debit)
 select e.household_id,e.id,p_month,e.due_date,case when e.amount_mode='variable' then coalesce(prior.amount_sen,e.expected_amount_sen) else e.expected_amount_sen end,e.amount_mode='variable',e.auto_debit
 from eligible e left join lateral(select i.amount_sen from public.commitment_instances i where i.household_id=e.household_id and i.commitment_id=e.id and i.period_start<p_month and not i.is_estimate order by i.period_start desc limit 1) prior on true
 on conflict(household_id,commitment_id,period_start) do nothing returning *
 ), logged as (
 insert into public.audit_logs(household_id,actor_id,entity_type,entity_id,action,after_data)
 select household_id,null,'commitment_instance',id,'create',to_jsonb(inserted) from inserted returning id
 ) select count(*) into v_count from logged;
 return v_count;
end $$;
revoke all on function zaimu_private.generate_commitment_month(uuid,date) from public,anon,authenticated;
