-- Read-only sandbox paging: totals calculated over full authorized data before page limit.
create function public.uat_bills_page(p_household uuid,p_query text default '',p_filter text default 'all',p_sort text default 'due',p_offset integer default 0,p_limit integer default 25)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare r jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.households h join public.household_members m on m.household_id=h.id where h.id=p_household and h.is_uat and m.user_id=auth.uid() and m.active) then raise exception 'Access denied' using errcode='42501';end if;
 if p_query is null or length(p_query)>120 or p_filter is null or p_filter not in ('all','estimate','paid','partial','unpaid') or p_sort is null or p_sort not in ('due','latest','outstanding') or p_offset is null or p_offset<0 or p_limit is null or p_limit not between 1 and 100 then raise exception 'Invalid page parameters' using errcode='22023';end if;
 with base as materialized (
 select b.*,c.name,c.priority,case when b.is_estimate then 'estimate' when b.outstanding_sen=0 then 'paid' when b.paid_sen>0 then 'partial' else 'unpaid' end as status
 from public.commitment_balances b join public.commitments c on c.household_id=b.household_id and c.id=b.commitment_id where b.household_id=p_household
 ), filtered as materialized (
 select * from base where (p_filter='all' or status=p_filter) and (strpos(lower(name),lower(trim(p_query)))>0 or strpos(due_on::text,trim(p_query))>0 or trim(p_query)='')
 ), page as (
 select *,row_number() over(order by case when p_sort='outstanding' then outstanding_sen end desc nulls last,case when p_sort='latest' then due_on end desc nulls last,due_on,id) as position
 from filtered order by position offset p_offset limit p_limit
 )
 select jsonb_build_object('version',1,'offset',p_offset,'limit',p_limit,'total_count',(select count(*) from base),'matched_count',(select count(*) from filtered),
 'totals',(select jsonb_build_object('amount_sen',coalesce(sum(amount_sen),0)::text,'paid_sen',coalesce(sum(paid_sen),0)::text,'outstanding_sen',coalesce(sum(outstanding_sen),0)::text,'confirmed_outstanding_sen',coalesce(sum(outstanding_sen) filter(where not is_estimate),0)::text,'estimated_outstanding_sen',coalesce(sum(outstanding_sen) filter(where is_estimate),0)::text,'excess_count',count(*) filter(where excess_sen>0)) from base),
 'rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'commitment_id',commitment_id,'name',name,'priority',priority,'period_start',period_start,'due_on',due_on,'amount_sen',amount_sen::text,'paid_sen',paid_sen::text,'outstanding_sen',outstanding_sen::text,'is_estimate',is_estimate,'expected_debit',expected_debit,'status',status) order by position) from page),'[]'::jsonb)) into r;
 return r;
end $$;
revoke all on function public.uat_bills_page(uuid,text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.uat_bills_page(uuid,text,text,text,integer,integer) to authenticated;

-- Same date and cash semantics as dashboard v1/v2. Page is never a simulator total.
create function public.uat_calendar_page(p_household uuid,p_days integer default 30,p_offset integer default 0,p_limit integer default 50)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;r jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.households h join public.household_members m on m.household_id=h.id where h.id=p_household and h.is_uat and m.user_id=auth.uid() and m.active) then raise exception 'Access denied' using errcode='42501';end if;
 if p_days is null or p_days not in (7,14,30,90) or p_offset is null or p_offset<0 or p_limit is null or p_limit not between 1 and 100 then raise exception 'Invalid page parameters' using errcode='22023';end if;
 with events as materialized (
 select event_id,event_type,title,due_on,amount_sen,is_estimate,
 case when event_type='unpaid_service' then 'unpaid_invoice' when event_type='warranty' then 'noncash_reminder' when due_on<d then 'past_date' else 'upcoming' end as date_status
 from public.financial_forecast where household_id=p_household and due_on<=d+p_days-1
 ), page as (select * from events order by due_on,event_id offset p_offset limit p_limit)
 select jsonb_build_object('version',1,'as_of',d,'until',d+p_days-1,'days',p_days,'offset',p_offset,'limit',p_limit,'matched_count',(select count(*) from events),
 'summary',(select jsonb_build_object('days',p_days,'confirmed_sen',coalesce(sum(amount_sen) filter(where not is_estimate and event_type<>'warranty'),0)::text,'estimated_sen',coalesce(sum(amount_sen) filter(where is_estimate and event_type<>'warranty'),0)::text,'unknown_count',count(*) filter(where amount_sen is null and event_type<>'warranty'),'noncash_reminder_count',count(*) filter(where event_type='warranty'),'prior_date_known_sen',coalesce(sum(amount_sen) filter(where due_on<d and event_type<>'warranty'),0)::text) from events),
 'forecast_complete',false,'rows',coalesce((select jsonb_agg(jsonb_build_object('event_id',event_id,'event_type',event_type,'title',title,'due_on',due_on,'amount_sen',amount_sen::text,'is_estimate',is_estimate,'date_status',date_status) order by due_on,event_id) from page),'[]'::jsonb)) into r;
 return r;
end $$;
revoke all on function public.uat_calendar_page(uuid,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.uat_calendar_page(uuid,integer,integer,integer) to authenticated;

-- Preserve report response shape; quarantine overfunded records exactly as dashboard.
create or replace function public.uat_finance_report(p_household uuid,p_from date,p_to date) returns jsonb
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
 ), checked as (
 select r.*,coalesce((select sum(f.amount_sen) from funds f where f.id=r.id),0) allocated from rows r where r.cash_out_sen>0
 ), all_funds as (
 select f.category,f.owner_kind,f.owner_user_id,f.amount_sen from funds f join checked r on r.id=f.id where r.allocated<=r.cash_out_sen
 union all
 select r.category,'unallocated'::text,null::uuid,r.cash_out_sen-case when r.allocated>r.cash_out_sen then 0 else r.allocated end
 from checked r where r.allocated<>r.cash_out_sen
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
