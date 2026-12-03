-- B04: Partner A -> Partner B notifications for ALL outflow payments + Web Push subscriptions (RM0)

-- 1. Enrich notifications table with transaction_kind so UI can display clear badges
alter table public.notifications
  add column if not exists transaction_kind text not null default 'commitment_payment';

-- 2. Expand payment_inbox_event trigger to notify Partner B on ALL household outflows:
--    commitment_payment (bills), expense (daily expenses, shopping checkout, asset services),
--    and debt_repayment (payable debt settlements).
create or replace function zaimu_private.payment_inbox_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tx public.transactions%rowtype;
  evt text;
begin
  if new.entity_type <> 'transaction'
     or new.actor_id is null
     or new.action not in ('create', 'soft_delete', 'restore') then
    return new;
  end if;

  if not exists (
    select 1 from public.households where id = new.household_id and is_uat
  ) then
    return new;
  end if;

  select * into tx
  from public.transactions
  where id = new.entity_id
    and household_id = new.household_id
    and kind in ('commitment_payment', 'expense', 'debt_repayment');

  if not found then
    return new;
  end if;

  evt := case new.action
    when 'create' then 'payment_recorded'
    when 'soft_delete' then 'payment_removed'
    else 'payment_restored'
  end;

  insert into public.notifications (
    household_id,
    recipient_id,
    audit_id,
    event_type,
    transaction_kind,
    actor_id,
    transaction_id,
    title,
    amount_sen
  )
  select
    new.household_id,
    m.user_id,
    new.id,
    evt,
    tx.kind,
    new.actor_id,
    tx.id,
    tx.description,
    tx.amount_sen
  from public.household_members m
  where m.household_id = new.household_id
    and m.active
    and m.user_id <> new.actor_id
  on conflict (recipient_id, audit_id) do nothing;

  return new;
end $$;

revoke all on function zaimu_private.payment_inbox_event() from public, anon, authenticated;

-- 3. Web Push subscriptions table (strict per-user RLS; partner dispatch only via SECURITY DEFINER RPC)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id),
  user_id uuid not null,
  endpoint text not null check (length(endpoint) between 16 and 1000 and endpoint like 'https://%'),
  p256dh text not null check (length(p256dh) between 40 and 200),
  auth_key text not null check (length(auth_key) between 16 and 100),
  user_agent text check (user_agent is null or length(user_agent) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint),
  foreign key (household_id, user_id) references public.household_members(household_id, user_id)
);

create index if not exists push_subscriptions_hh_user_idx
  on public.push_subscriptions(household_id, user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

drop policy if exists push_subscriptions_own_manage on public.push_subscriptions;
create policy push_subscriptions_own_manage
  on public.push_subscriptions
  for all
  to authenticated
  using (
    user_id = (select auth.uid())
    and household_id in (
      select household_id
      from public.household_members
      where user_id = (select auth.uid()) and active
    )
  )
  with check (
    user_id = (select auth.uid())
    and household_id in (
      select household_id
      from public.household_members
      where user_id = (select auth.uid()) and active
    )
  );

-- 4. RPC: Partner notifications inbox with unread count & actor display name
create or replace function public.uat_notifications_inbox(
  p_household uuid,
  p_limit integer default 40
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 40), 100));
  v_unread integer;
  v_rows jsonb;
begin
  if v_uid is null
     or not exists (
       select 1
       from public.households h
       join public.household_members m on m.household_id = h.id
       where h.id = p_household
         and h.is_uat
         and m.user_id = v_uid
         and m.active
     ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select count(*)::int into v_unread
  from public.notifications n
  where n.household_id = p_household
    and n.recipient_id = v_uid
    and n.read_at is null;

  select coalesce(jsonb_agg(row_obj), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'id', n.id,
      'event_type', n.event_type,
      'transaction_kind', n.transaction_kind,
      'actor_id', n.actor_id,
      'actor_name', coalesce(nullif(trim(p.display_name), ''), 'Pasangan anda'),
      'transaction_id', n.transaction_id,
      'title', n.title,
      'amount_sen', n.amount_sen::text,
      'created_at', n.created_at,
      'read_at', n.read_at
    ) as row_obj
    from public.notifications n
    left join public.profiles p on p.user_id = n.actor_id
    where n.household_id = p_household
      and n.recipient_id = v_uid
    order by n.created_at desc
    limit v_limit
  ) sub;

  return jsonb_build_object(
    'unread_count', v_unread,
    'rows', v_rows
  );
end $$;

revoke all on function public.uat_notifications_inbox(uuid, integer) from public, anon, authenticated;
grant execute on function public.uat_notifications_inbox(uuid, integer) to authenticated;

-- 5. RPC: Mark single notification or ALL unread notifications as read
create or replace function public.uat_mark_notifications_read(
  p_household uuid,
  p_notification_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_updated integer;
begin
  if v_uid is null
     or not exists (
       select 1
       from public.households h
       join public.household_members m on m.household_id = h.id
       where h.id = p_household
         and h.is_uat
         and m.user_id = v_uid
         and m.active
     ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if p_notification_id is null then
    update public.notifications
    set read_at = now()
    where household_id = p_household
      and recipient_id = v_uid
      and read_at is null;
  else
    update public.notifications
    set read_at = now()
    where household_id = p_household
      and recipient_id = v_uid
      and id = p_notification_id
      and read_at is null;
  end if;

  get diagnostics v_updated = row_count;
  return v_updated;
end $$;

revoke all on function public.uat_mark_notifications_read(uuid, uuid) from public, anon, authenticated;
grant execute on function public.uat_mark_notifications_read(uuid, uuid) to authenticated;

-- 6. RPC: Retrieve active Web Push subscriptions of OTHER active household members (Partner B)
create or replace function public.uat_get_partner_push_subscriptions(p_household uuid)
returns table (
  endpoint text,
  p256dh text,
  auth_key text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null
     or not exists (
       select 1
       from public.households h
       join public.household_members m on m.household_id = h.id
       where h.id = p_household
         and h.is_uat
         and m.user_id = v_uid
         and m.active
     ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  return query
  select ps.endpoint, ps.p256dh, ps.auth_key
  from public.push_subscriptions ps
  join public.household_members m
    on m.household_id = ps.household_id
   and m.user_id = ps.user_id
   and m.active
  where ps.household_id = p_household
    and ps.user_id <> v_uid;
end $$;

revoke all on function public.uat_get_partner_push_subscriptions(uuid) from public, anon, authenticated;
grant execute on function public.uat_get_partner_push_subscriptions(uuid) to authenticated;

-- 7. RPC: Prune expired (404/410) push endpoint for an active household member
create or replace function public.uat_prune_push_subscription(
  p_household uuid,
  p_endpoint text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null
     or p_endpoint is null
     or not exists (
       select 1
       from public.households h
       join public.household_members m on m.household_id = h.id
       where h.id = p_household
         and h.is_uat
         and m.user_id = v_uid
         and m.active
     ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  delete from public.push_subscriptions
  where household_id = p_household
    and endpoint = p_endpoint;
end $$;

revoke all on function public.uat_prune_push_subscription(uuid, text) from public, anon, authenticated;
grant execute on function public.uat_prune_push_subscription(uuid, text) to authenticated;
