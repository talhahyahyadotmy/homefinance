-- Core ledger read model. All application writes remain closed pending atomic write APIs.
create table public.funding_sources (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id),
 name text not null check (length(trim(name)) between 1 and 120),
 owner_kind text not null check (owner_kind in ('member','joint','external','unallocated')),
 owner_user_id uuid,
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 unique(household_id,id),
 foreign key(household_id,owner_user_id) references public.household_members(household_id,user_id),
 check ((owner_kind='member') = (owner_user_id is not null))
);
create index funding_sources_owner_idx on public.funding_sources(household_id,owner_user_id);
create table public.transactions (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id),
 category_id uuid,
 recorded_by uuid not null,
 paid_by uuid,
 kind text not null check(kind in ('expense','commitment_payment','income','borrowing','debt_repayment','transfer','savings','receivable_collection')),
 amount_sen bigint not null check(amount_sen>0),
 occurred_on date not null,
 description text not null check(length(trim(description)) between 1 and 240),
 request_id uuid not null,
 created_at timestamptz not null default now(),
 deleted_at timestamptz,
 deleted_by uuid,
 unique(household_id,id),
 unique(household_id,request_id),
 foreign key(household_id,category_id) references public.categories(household_id,id),
 foreign key(household_id,recorded_by) references public.household_members(household_id,user_id),
 foreign key(household_id,paid_by) references public.household_members(household_id,user_id),
 foreign key(household_id,deleted_by) references public.household_members(household_id,user_id),
 check ((deleted_at is null) = (deleted_by is null))
);
create index transactions_household_date_idx on public.transactions(household_id,occurred_on) where deleted_at is null;
create index transactions_category_idx on public.transactions(household_id,category_id);
create index transactions_recorded_by_idx on public.transactions(household_id,recorded_by);
create index transactions_paid_by_idx on public.transactions(household_id,paid_by);
create index transactions_deleted_by_idx on public.transactions(household_id,deleted_by);
create table public.payment_allocations (
 household_id uuid not null,
 transaction_id uuid not null,
 commitment_instance_id uuid not null,
 amount_sen bigint not null check(amount_sen>0),
 created_at timestamptz not null default now(),
 primary key(household_id,transaction_id,commitment_instance_id),
 foreign key(household_id,transaction_id) references public.transactions(household_id,id),
 foreign key(household_id,commitment_instance_id) references public.commitment_instances(household_id,id)
);
create index payment_allocations_instance_idx on public.payment_allocations(household_id,commitment_instance_id);
create table public.contributions (
 household_id uuid not null,
 transaction_id uuid not null,
 funding_source_id uuid not null,
 amount_sen bigint not null check(amount_sen>0),
 created_at timestamptz not null default now(),
 primary key(household_id,transaction_id,funding_source_id),
 foreign key(household_id,transaction_id) references public.transactions(household_id,id),
 foreign key(household_id,funding_source_id) references public.funding_sources(household_id,id)
);
create index contributions_funding_idx on public.contributions(household_id,funding_source_id);
create table public.audit_logs (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id),
 actor_id uuid,
 entity_type text not null,
 entity_id uuid not null,
 action text not null check(action in ('create','update','soft_delete','restore','purge')),
 before_data jsonb,
 after_data jsonb,
 created_at timestamptz not null default now(),
 foreign key(household_id,actor_id) references public.household_members(household_id,user_id)
);
create index audit_logs_household_date_idx on public.audit_logs(household_id,created_at);
create index audit_logs_actor_idx on public.audit_logs(household_id,actor_id);
alter table public.funding_sources enable row level security;
alter table public.transactions enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.contributions enable row level security;
alter table public.audit_logs enable row level security;
revoke all on public.funding_sources,public.transactions,public.payment_allocations,public.contributions,public.audit_logs from public,anon,authenticated;
grant select on public.funding_sources,public.transactions,public.payment_allocations,public.contributions,public.audit_logs to authenticated;
create policy funding_read_member on public.funding_sources for select to authenticated using (household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy transactions_read_member on public.transactions for select to authenticated using (household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy allocations_read_member on public.payment_allocations for select to authenticated using (household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy contributions_read_member on public.contributions for select to authenticated using (household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy audit_read_member on public.audit_logs for select to authenticated using (household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
-- Each allocation contributes once. Joining funding splits here would multiply payments.
create view public.commitment_balances with (security_invoker=true) as
select i.id,i.household_id,i.commitment_id,i.period_start,i.due_on,i.amount_sen,i.is_estimate,i.expected_debit,
 coalesce(p.paid_sen,0) as paid_sen,
 greatest(i.amount_sen-coalesce(p.paid_sen,0),0) as outstanding_sen,
 greatest(coalesce(p.paid_sen,0)-i.amount_sen,0) as excess_sen
from public.commitment_instances i
left join (
 select a.household_id,a.commitment_instance_id,sum(a.amount_sen) as paid_sen
 from public.payment_allocations a
 join public.transactions t on t.household_id=a.household_id and t.id=a.transaction_id
 where t.deleted_at is null and t.kind in ('expense','commitment_payment','debt_repayment')
 group by a.household_id,a.commitment_instance_id
) p on p.household_id=i.household_id and p.commitment_instance_id=i.id;
revoke all on public.commitment_balances from public,anon,authenticated;
grant select on public.commitment_balances to authenticated;
