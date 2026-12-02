-- Project future scheduled bills without creating payable records or cash movements.
create view public.projected_commitment_calendar with(security_invoker=true) as
with current_month as (select date_trunc('month',now() at time zone 'Asia/Kuala_Lumpur')::date m),
periods as (select gs::date period_start from current_month cross join lateral generate_series(m::timestamp,(m+interval '4 months')::timestamp,interval '1 month') gs),
scheduled as (
select c.*,p.period_start,(extract(year from age(p.period_start,date_trunc('month',c.starts_on)::date))*12+extract(month from age(p.period_start,date_trunc('month',c.starts_on)::date)))::int as month_offset,
(p.period_start+(least(coalesce(c.due_day,extract(day from c.starts_on)::int),extract(day from (p.period_start+interval '1 month - 1 day'))::int)-1))::date as due_date
from public.commitments c cross join periods p where c.archived_at is null and c.starts_on<(p.period_start+interval '1 month')::date
)
select s.household_id,'projection:'||s.id::text||':'||s.period_start::text as event_id,'projected_bill'::text as event_type,s.name as title,s.due_date as due_on,
(case when s.amount_mode='variable' then coalesce(prior.amount_sen,s.expected_amount_sen) else s.expected_amount_sen end)::numeric as amount_sen,true as is_estimate
from scheduled s left join lateral(select i.amount_sen from public.commitment_instances i where i.household_id=s.household_id and i.commitment_id=s.id and i.period_start<s.period_start and not i.is_estimate order by i.period_start desc limit 1) prior on true
where s.due_date>=s.starts_on and (s.ends_on is null or s.due_date<=s.ends_on)
and (s.frequency='monthly' or (s.frequency='installment' and s.ends_on is not null) or (s.frequency='annual' and s.month_offset%12=0) or (s.frequency='half_yearly' and s.month_offset%6=0) or (s.frequency='one_off' and s.month_offset=0))
and not exists(select 1 from public.commitment_instances i where i.household_id=s.household_id and i.commitment_id=s.id and i.period_start=s.period_start);
revoke all on public.projected_commitment_calendar from public,anon,authenticated;
grant select on public.projected_commitment_calendar to authenticated;
create view public.financial_forecast with(security_invoker=true) as
select * from public.financial_calendar union all select * from public.projected_commitment_calendar;
revoke all on public.financial_forecast from public,anon,authenticated;
grant select on public.financial_forecast to authenticated;
