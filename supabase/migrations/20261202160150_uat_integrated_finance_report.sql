-- Read-only reporting for the UAT household; all amounts are integer sen.
create view public.finance_report_rows with(security_invoker=true) as
select t.household_id,t.id,t.occurred_on,t.description,t.kind,t.recorded_by,t.paid_by,
coalesce(c.name,'Uncategorized') as category,t.amount_sen,
case when t.kind in ('expense','commitment_payment','debt_repayment') then t.amount_sen else 0 end as cash_out_sen,
case when t.kind in ('income','borrowing','receivable_collection') then t.amount_sen else 0 end as cash_in_sen,
case when t.kind in ('expense','commitment_payment') then t.amount_sen when t.kind='debt_repayment' and d.transaction_id is not null then d.interest_sen when t.kind='debt_repayment' then null else 0 end as expense_sen,
case when t.kind='debt_repayment' then d.principal_sen else 0 end as principal_repaid_sen,
case when t.kind='income' then t.amount_sen else 0 end as income_sen,
case when t.kind='borrowing' then t.amount_sen else 0 end as borrowed_sen,
case when t.kind='receivable_collection' then t.amount_sen else 0 end as collected_sen,
case when t.kind in ('transfer','savings') then t.amount_sen else 0 end as internal_movement_sen
from public.transactions t left join public.categories c on c.household_id=t.household_id and c.id=t.category_id
left join public.debt_settlements d on d.household_id=t.household_id and d.transaction_id=t.id
where t.deleted_at is null;
revoke all on public.finance_report_rows from public,anon,authenticated;
grant select on public.finance_report_rows to authenticated;
create function public.uat_finance_report(p_household uuid,p_from date,p_to date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.households h join public.household_members m on m.household_id=h.id where h.id=p_household and h.is_uat and m.user_id=auth.uid() and m.active) then raise exception 'Access denied' using errcode='42501';end if;
 if p_from is not null and p_to is not null and p_from>p_to then raise exception 'Invalid period' using errcode='22023';end if;
 if (select count(*) from public.finance_report_rows where household_id=p_household and (p_from is null or occurred_on>=p_from) and (p_to is null or occurred_on<=p_to))>10000 then raise exception 'Select a smaller period' using errcode='22023';end if;
 with rows as materialized (
 select * from public.finance_report_rows where household_id=p_household and (p_from is null or occurred_on>=p_from) and (p_to is null or occurred_on<=p_to)
 ), funds as (
 select r.id,r.category,f.owner_kind,f.owner_user_id,sum(c.amount_sen) as amount_sen
 from rows r join public.contributions c on c.household_id=r.household_id and c.transaction_id=r.id
 join public.funding_sources f on f.household_id=c.household_id and f.id=c.funding_source_id
 where r.cash_out_sen>0 group by r.id,r.category,f.owner_kind,f.owner_user_id
 ), all_funds as (
 select category,owner_kind,owner_user_id,amount_sen from funds
 union all
 select r.category,'unallocated'::text,null::uuid,r.cash_out_sen-coalesce((select sum(f.amount_sen) from funds f where f.id=r.id),0)
 from rows r where r.cash_out_sen>coalesce((select sum(f.amount_sen) from funds f where f.id=r.id),0)
 ), contribution as (
 select category,owner_kind,owner_user_id,sum(amount_sen) as amount_sen from all_funds group by category,owner_kind,owner_user_id
 ), cats as (
 select category,sum(cash_out_sen) as cash_out_sen,sum(expense_sen) as known_expense_sen from rows group by category
 )
 select jsonb_build_object(
 'summary',(select jsonb_build_object('count',count(*),'cash_out_sen',coalesce(sum(cash_out_sen),0),'cash_in_sen',coalesce(sum(cash_in_sen),0),'known_expense_sen',coalesce(sum(expense_sen),0),'principal_repaid_sen',coalesce(sum(principal_repaid_sen),0),'income_sen',coalesce(sum(income_sen),0),'borrowed_sen',coalesce(sum(borrowed_sen),0),'collected_sen',coalesce(sum(collected_sen),0),'internal_movement_sen',coalesce(sum(internal_movement_sen),0),'unknown_debt_split',count(*) filter(where expense_sen is null),'funding_mismatch',count(*) filter(where cash_out_sen>0 and cash_out_sen<>coalesce((select sum(f.amount_sen) from funds f where f.id=rows.id),0))) from rows),
 'categories',coalesce((select jsonb_agg(to_jsonb(cats) order by category) from cats),'[]'::jsonb),
 'contributions',coalesce((select jsonb_agg(to_jsonb(contribution) order by category,owner_kind,owner_user_id) from contribution),'[]'::jsonb),
 'transactions',coalesce((select jsonb_agg(to_jsonb(rows) order by occurred_on desc,id) from rows),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.uat_finance_report(uuid,date,date) from public,anon,authenticated;
grant execute on function public.uat_finance_report(uuid,date,date) to authenticated;