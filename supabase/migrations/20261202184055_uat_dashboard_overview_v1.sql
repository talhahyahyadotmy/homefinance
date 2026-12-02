create or replace function public.uat_dashboard_overview(p_household uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Kuala_Lumpur')::date; m date:=date_trunc('month',d)::date; n date:=(m+interval '1 month')::date; result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.households h join public.household_members hm on hm.household_id=h.id where h.id=p_household and h.is_uat and hm.user_id=auth.uid() and hm.active) then raise exception 'Access denied' using errcode='42501';end if;
 with bills as materialized (
 select b.*,c.name,c.priority from public.commitment_balances b join public.commitments c on c.household_id=b.household_id and c.id=b.commitment_id where b.household_id=p_household
 ), current_bills as (
 select * from bills where period_start>=m and period_start<n
 ), arrears as (
 select * from bills where period_start<m and due_on<d and outstanding_sen>0
 ), events as materialized (
 select event_id,event_type,title,due_on,amount_sen,is_estimate from public.financial_forecast where household_id=p_household and due_on<=d+89
 ), horizons as (
 select h.days,coalesce(sum(e.amount_sen) filter(where not e.is_estimate and e.event_type<>'warranty'),0)::text as confirmed_sen,
 coalesce(sum(e.amount_sen) filter(where e.is_estimate and e.event_type<>'warranty'),0)::text as estimated_sen,
 count(e.event_id) filter(where e.amount_sen is null and e.event_type<>'warranty') as unknown_count,
 count(e.event_id) filter(where e.event_type='warranty') as noncash_reminder_count
 from (values(7),(14),(30),(90)) h(days) left join events e on e.due_on<=d+h.days-1 group by h.days
 ), cash as materialized (
 select id,household_id,cash_out_sen from public.finance_report_rows where household_id=p_household and occurred_on>=m and occurred_on<=d and cash_out_sen>0
 ), splits as materialized (
 select c.id,f.owner_kind,f.owner_user_id,sum(co.amount_sen) amount_sen from cash c join public.contributions co on co.household_id=c.household_id and co.transaction_id=c.id join public.funding_sources f on f.household_id=co.household_id and f.id=co.funding_source_id group by c.id,f.owner_kind,f.owner_user_id
 ), checked as (
 select c.*,coalesce((select sum(s.amount_sen) from splits s where s.id=c.id),0) as allocated from cash c
 ), funding as (
 select s.owner_kind,s.owner_user_id,s.amount_sen from splits s join checked c on c.id=s.id where c.allocated<=c.cash_out_sen
 union all select 'unallocated',null::uuid,c.cash_out_sen-case when c.allocated>c.cash_out_sen then 0 else c.allocated end from checked c where c.allocated<>c.cash_out_sen
 ), owners as (
 select owner_kind,owner_user_id,sum(amount_sen)::text amount_sen from funding group by owner_kind,owner_user_id
 ), attention as (
 select e.event_id,e.event_type,e.title,e.due_on,e.amount_sen::text amount_sen,e.is_estimate,
 case when e.event_type='unpaid_service' then 'unpaid_invoice' when e.event_type='warranty' then 'noncash_reminder' when e.due_on<d then 'past_date' else 'upcoming' end as date_status
 from events e where e.due_on<=d+6 order by e.due_on,e.event_id limit 12
 )
 select jsonb_build_object('version',1,'household_id',p_household,'as_of',d,'month_start',m,'scope','sandbox',
 'current_month',(select jsonb_build_object('count',count(*),'confirmed_total_sen',coalesce(sum(amount_sen) filter(where not is_estimate),0)::text,'confirmed_paid_sen',coalesce(sum(least(paid_sen,amount_sen)) filter(where not is_estimate),0)::text,'confirmed_outstanding_sen',coalesce(sum(outstanding_sen) filter(where not is_estimate),0)::text,'estimated_outstanding_sen',coalesce(sum(outstanding_sen) filter(where is_estimate),0)::text,'paid_count',count(*) filter(where not is_estimate and outstanding_sen=0),'estimate_count',count(*) filter(where is_estimate),'excess_count',count(*) filter(where excess_sen>0)) from current_bills),
 'arrears',(select jsonb_build_object('count',count(*),'confirmed_sen',coalesce(sum(outstanding_sen) filter(where not is_estimate),0)::text,'estimated_sen',coalesce(sum(outstanding_sen) filter(where is_estimate),0)::text) from arrears),
 'required_funds',jsonb_build_object('confirmed_sen',(coalesce((select sum(outstanding_sen) from current_bills where not is_estimate),0)+coalesce((select sum(outstanding_sen) from arrears where not is_estimate),0))::text,'estimated_sen',(coalesce((select sum(outstanding_sen) from current_bills where is_estimate),0)+coalesce((select sum(outstanding_sen) from arrears where is_estimate),0))::text),
 'forecast',(select jsonb_agg(to_jsonb(horizons) order by days) from horizons),
 'attention',coalesce((select jsonb_agg(to_jsonb(attention) order by due_on,event_id) from attention),'[]'::jsonb),
 'attention_count',(select count(*) from events where due_on<=d+6),
 'contribution',jsonb_build_object('cash_out_sen',(select coalesce(sum(cash_out_sen),0)::text from cash),'mismatch_count',(select count(*) from checked where allocated<>cash_out_sen),'owners',coalesce((select jsonb_agg(to_jsonb(owners) order by owner_kind,owner_user_id) from owners),'[]'::jsonb))
 ) into result;
 return result;
end $$;
revoke all on function public.uat_dashboard_overview(uuid) from public,anon;
grant execute on function public.uat_dashboard_overview(uuid) to authenticated;
