-- Additive coverage metadata; do not change the v1 response or write any financial rows.
create function public.uat_dashboard_overview_v2(p_household uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare r jsonb; d date; m date; n date; coverage jsonb; cash_paid numeric;
begin
 -- v1 enforces active sandbox membership before any further read.
 r:=public.uat_dashboard_overview(p_household);
 d:=(r->>'as_of')::date; m:=(r->>'month_start')::date; n:=(m+interval '1 month')::date;
 with projected as (
 select amount_sen from public.projected_commitment_calendar where household_id=p_household and due_on>=m and due_on<n
 ), flexible as (
 select c.id from public.commitments c where c.household_id=p_household and c.archived_at is null and c.frequency='flexible'
 and c.starts_on<n and (c.ends_on is null or c.ends_on>=m)
 and not exists(select 1 from public.commitment_instances i where i.household_id=c.household_id and i.commitment_id=c.id and i.period_start>=m and i.period_start<n)
 ), mileage as (
 select md.next_due_km,a.odometer_km from public.maintenance_due md join public.assets a on a.household_id=md.household_id and a.id=md.asset_id
 where md.household_id=p_household and md.interval_km is not null and md.next_due_on is null
 ), debt as (
 select id from public.debt_balances where household_id=p_household and direction='payable' and remaining_principal_sen>0
 ), undated_shopping as (
 select id from public.shopping_lists where household_id=p_household and transaction_id is null and planned_on is null
 )
 select jsonb_build_object(
 'unissued_scheduled_count',(select count(*) from projected),
 'unissued_scheduled_estimate_sen',(select coalesce(sum(amount_sen),0)::text from projected),
 'unissued_flexible_count',(select count(*) from flexible),
 'mileage_only_count',(select count(*) from mileage),
 'mileage_due_now_count',(select count(*) from mileage where odometer_km>=next_due_km),
 'mileage_unknown_count',(select count(*) from mileage where odometer_km is null or next_due_km is null),
 'unscheduled_payable_debt_count',(select count(*) from debt),
 'undated_shopping_count',(select count(*) from undated_shopping),
 'arbitrary_planned_spend_supported',false,
 'debt_schedule_supported',false,
 'required_funds_generated_only',true,
 'forecast_complete',false
 ) into coverage;
 select coalesce(sum(a.amount_sen),0) into cash_paid
 from public.payment_allocations a join public.transactions t on t.household_id=a.household_id and t.id=a.transaction_id
 where a.household_id=p_household and t.deleted_at is null and t.kind in ('expense','commitment_payment','debt_repayment')
 and t.occurred_on>=m and t.occurred_on<=d;
 return r||jsonb_build_object('version',2,'coverage',coverage,
 'payments',jsonb_build_object('actual_month_allocated_sen',cash_paid::text,'progress_basis','instance_period_start','cash_basis','transaction_occurred_on'));
end $$;
revoke all on function public.uat_dashboard_overview_v2(uuid) from public,anon,authenticated;
grant execute on function public.uat_dashboard_overview_v2(uuid) to authenticated;
