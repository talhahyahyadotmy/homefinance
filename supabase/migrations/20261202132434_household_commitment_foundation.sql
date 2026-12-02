-- Initial read-only household and commitments foundation.
-- Client writes intentionally disabled until atomic RPCs and audit tests are implemented.
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  currency text not null default 'MYR' check (currency = 'MYR'),
  timezone text not null default 'Asia/Kuala_Lumpur',
  created_at timestamptz not null default now()
);
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 100),
  created_at timestamptz not null default now()
);
create table public.household_members (
  household_id uuid not null references public.households(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('admin','member')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (household_id,user_id)
);
create index household_members_user_idx on public.household_members(user_id,household_id) where active;
create table public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  email text not null check (email = lower(trim(email)) and length(email) between 3 and 254),
  invited_by uuid not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (household_id,invited_by) references public.household_members(household_id,user_id),
  check (expires_at > created_at)
);
create index household_invitations_household_idx on public.household_invitations(household_id,invited_by);
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  name text not null check (length(trim(name)) between 1 and 120),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id,id)
);
create unique index categories_active_name_idx on public.categories(household_id,lower(trim(name))) where archived_at is null;
create table public.commitments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  category_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 160),
  frequency text not null check (frequency in ('monthly','annual','half_yearly','installment','one_off','flexible')),
  amount_mode text not null check (amount_mode in ('fixed','variable')),
  expected_amount_sen bigint not null check (expected_amount_sen >= 0),
  due_day smallint check (due_day between 1 and 31),
  auto_debit boolean not null default false,
  priority smallint not null default 3 check (priority between 1 and 4),
  starts_on date not null,
  ends_on date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id,id),
  foreign key (household_id,category_id) references public.categories(household_id,id),
  check (ends_on is null or ends_on >= starts_on)
);
create index commitments_category_idx on public.commitments(household_id,category_id);
create table public.commitment_instances (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  commitment_id uuid not null,
  period_start date not null,
  due_on date not null,
  amount_sen bigint not null check (amount_sen >= 0),
  is_estimate boolean not null default false,
  expected_debit boolean not null default false,
  created_at timestamptz not null default now(),
  unique (household_id,id),
  unique (household_id,commitment_id,period_start),
  foreign key (household_id,commitment_id) references public.commitments(household_id,id)
);
create index commitment_instances_due_idx on public.commitment_instances(household_id,due_on);
alter table public.households enable row level security;
alter table public.profiles enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invitations enable row level security;
alter table public.categories enable row level security;
alter table public.commitments enable row level security;
alter table public.commitment_instances enable row level security;
revoke all on public.households,public.profiles,public.household_members,public.household_invitations,public.categories,public.commitments,public.commitment_instances from public,anon,authenticated;
grant select on public.households,public.profiles,public.household_members,public.categories,public.commitments,public.commitment_instances to authenticated;
create policy profiles_read_self on public.profiles for select to authenticated using (user_id = (select auth.uid()));
create policy membership_read_self on public.household_members for select to authenticated using (user_id = (select auth.uid()) and active);
create policy households_read_member on public.households for select to authenticated using (id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy categories_read_member on public.categories for select to authenticated using (household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy commitments_read_member on public.commitments for select to authenticated using (household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy instances_read_member on public.commitment_instances for select to authenticated using (household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
