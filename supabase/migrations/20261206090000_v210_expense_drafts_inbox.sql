-- V2.10: Auto-Detect Expense Drafts Inbox (Online / Debit / PayWave / DuitNow)
-- Reuses household_ebill_keys Bearer token so households manage only ONE webhook key.
-- Incoming webhooks land safely in public.expense_drafts (status = 'pending') for 1-click user review.

create table if not exists public.expense_drafts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  source text not null check (source in ('apple_pay', 'android_notification', 'gmail_alert', 'manual_webhook')),
  provider text check (provider is null or length(trim(provider)) <= 60),
  merchant text not null check (length(trim(merchant)) between 1 and 180),
  amount_sen bigint not null check (amount_sen > 0 and amount_sen <= 1000000000),
  occurred_on date not null,
  payment_channel text check (payment_channel is null or length(trim(payment_channel)) <= 40),
  suggested_category text check (suggested_category is null or length(trim(suggested_category)) <= 60),
  raw_excerpt text check (raw_excerpt is null or length(raw_excerpt) <= 400),
  dedupe_key text check (dedupe_key is null or length(dedupe_key) <= 128),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'dismissed')),
  confirmed_transaction_id uuid references public.transactions(id) on delete set null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists expense_drafts_household_status_idx
  on public.expense_drafts (household_id, status, created_at desc);

create unique index if not exists expense_drafts_pending_dedupe_uidx
  on public.expense_drafts (household_id, dedupe_key)
  where status = 'pending' and dedupe_key is not null;

alter table public.expense_drafts enable row level security;

drop policy if exists expense_drafts_member_select on public.expense_drafts;
create policy expense_drafts_member_select
  on public.expense_drafts
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.household_members m
      where m.household_id = expense_drafts.household_id
        and m.user_id = auth.uid()
        and m.active
    )
  );

revoke insert, update, delete on table public.expense_drafts from public, anon, authenticated;
grant select on table public.expense_drafts to authenticated;

-- Token-authenticated ingestion of an auto-detected expense into the Pending Review inbox.
create or replace function public.expense_ingest_draft_by_token(
  p_token text,
  p_source text,
  p_provider text,
  p_merchant text,
  p_amount_sen bigint,
  p_occurred_on date default null,
  p_payment_channel text default null,
  p_suggested_category text default null,
  p_raw_excerpt text default null,
  p_dedupe_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_household uuid;
  v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_date date;
  v_merchant text := trim(coalesce(p_merchant, ''));
  v_provider text := nullif(left(trim(coalesce(p_provider, '')), 60), '');
  v_channel text := nullif(left(trim(coalesce(p_payment_channel, '')), 40), '');
  v_suggested text := nullif(left(trim(coalesce(p_suggested_category, '')), 60), '');
  v_excerpt text := nullif(left(trim(coalesce(p_raw_excerpt, '')), 400), '');
  v_dedupe text := nullif(left(trim(coalesce(p_dedupe_key, '')), 128), '');
  v_draft_id uuid;
begin
  if p_token is null or length(trim(p_token)) not between 32 and 128 then
    raise exception 'Invalid webhook token' using errcode = '42501';
  end if;

  if p_source is null or p_source not in ('apple_pay', 'android_notification', 'gmail_alert', 'manual_webhook') then
    raise exception 'Invalid expense source' using errcode = '22023';
  end if;

  if length(v_merchant) not between 1 and 180
    or p_amount_sen is null
    or p_amount_sen <= 0
    or p_amount_sen > 1000000000
  then
    raise exception 'Invalid expense draft payload' using errcode = '22023';
  end if;

  v_hash := encode(pg_catalog.sha256(convert_to(trim(p_token), 'UTF8')), 'hex');

  select k.household_id into v_household
  from zaimu_private.household_ebill_keys k
  join public.households h on h.id = k.household_id
  where k.token_hash = v_hash and k.enabled and h.is_uat;

  if v_household is null then
    raise exception 'Unauthorized webhook token' using errcode = '42501';
  end if;

  v_date := coalesce(p_occurred_on, v_today);
  if v_date < v_today - 60 or v_date > v_today + 7 then
    v_date := v_today;
  end if;

  insert into public.expense_drafts (
    household_id,
    source,
    provider,
    merchant,
    amount_sen,
    occurred_on,
    payment_channel,
    suggested_category,
    raw_excerpt,
    dedupe_key
  )
  values (
    v_household,
    p_source,
    v_provider,
    v_merchant,
    p_amount_sen,
    v_date,
    v_channel,
    v_suggested,
    v_excerpt,
    v_dedupe
  )
  on conflict (household_id, dedupe_key)
    where status = 'pending' and dedupe_key is not null
  do nothing
  returning id into v_draft_id;

  update zaimu_private.household_ebill_keys
  set last_received_at = now()
  where household_id = v_household;

  if v_draft_id is null then
    return jsonb_build_object(
      'household_id', v_household,
      'draft_id', null,
      'deduplicated', true
    );
  end if;

  return jsonb_build_object(
    'household_id', v_household,
    'draft_id', v_draft_id,
    'deduplicated', false
  );
end $$;

revoke all on function public.expense_ingest_draft_by_token(text, text, text, text, bigint, date, text, text, text, text) from public;
grant execute on function public.expense_ingest_draft_by_token(text, text, text, text, bigint, date, text, text, text, text) to anon, authenticated, service_role;

-- Authenticated household member resolves a pending expense draft (confirmed or dismissed).
create or replace function zaimu_private.uat_resolve_expense_draft(
  p_household uuid,
  p_draft_id uuid,
  p_status text,
  p_transaction_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  v_updated integer := 0;
begin
  if a is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_household is null or p_draft_id is null or p_status not in ('confirmed', 'dismissed') then
    raise exception 'Invalid draft resolution' using errcode = '22023';
  end if;
  if p_status = 'confirmed' and p_transaction_id is null then
    raise exception 'Confirmed draft requires transaction id' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for share;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members
  where household_id = p_household and user_id = a and active
  for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  update public.expense_drafts
  set
    status = p_status,
    confirmed_transaction_id = case when p_status = 'confirmed' then p_transaction_id else null end,
    reviewed_by = a,
    reviewed_at = now()
  where id = p_draft_id
    and household_id = p_household
    and status = 'pending';

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end $$;

revoke all on function zaimu_private.uat_resolve_expense_draft(uuid, uuid, text, uuid) from public, anon, authenticated;

create or replace function public.uat_resolve_expense_draft(
  p_household uuid,
  p_draft_id uuid,
  p_status text,
  p_transaction_id uuid default null
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select zaimu_private.uat_resolve_expense_draft(p_household, p_draft_id, p_status, p_transaction_id);
$$;

revoke all on function public.uat_resolve_expense_draft(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.uat_resolve_expense_draft(uuid, uuid, text, uuid) to authenticated;
