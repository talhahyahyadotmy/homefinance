-- In-app inbox for sandbox payment events only. No external delivery.
create table public.notifications (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id),
 recipient_id uuid not null,
 audit_id uuid not null references public.audit_logs(id),
 event_type text not null check(event_type in ('payment_recorded','payment_removed','payment_restored')),
 actor_id uuid not null,
 transaction_id uuid not null,
 title text not null,
 amount_sen bigint not null check(amount_sen>0),
 created_at timestamptz not null default now(),
 read_at timestamptz,
 unique(recipient_id,audit_id),
 foreign key(household_id,recipient_id) references public.household_members(household_id,user_id),
 foreign key(household_id,actor_id) references public.household_members(household_id,user_id),
 foreign key(household_id,transaction_id) references public.transactions(household_id,id)
);
create index notifications_inbox_idx on public.notifications(recipient_id,household_id,created_at desc);
create index notifications_transaction_idx on public.notifications(household_id,transaction_id);
create index notifications_audit_idx on public.notifications(audit_id);
create index notifications_actor_idx on public.notifications(household_id,actor_id);
alter table public.notifications enable row level security;
revoke all on public.notifications from public,anon,authenticated;
grant select on public.notifications to authenticated;
grant update(read_at) on public.notifications to authenticated;
create policy notification_recipient_read on public.notifications for select to authenticated using (recipient_id=(select auth.uid()) and household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));
create policy notification_recipient_update on public.notifications for update to authenticated using (recipient_id=(select auth.uid()) and household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active)) with check (recipient_id=(select auth.uid()) and household_id in (select household_id from public.household_members where user_id=(select auth.uid()) and active));

create function zaimu_private.payment_inbox_event() returns trigger language plpgsql security definer set search_path='' as $$
declare tx public.transactions%rowtype; evt text;
begin
 if new.entity_type<>'transaction' or new.actor_id is null or new.action not in ('create','soft_delete','restore') then return new;end if;
 if not exists(select 1 from public.households where id=new.household_id and is_uat) then return new;end if;
 select * into tx from public.transactions where id=new.entity_id and household_id=new.household_id and kind='commitment_payment';
 if not found then return new;end if;
 evt:=case new.action when 'create' then 'payment_recorded' when 'soft_delete' then 'payment_removed' else 'payment_restored' end;
 insert into public.notifications(household_id,recipient_id,audit_id,event_type,actor_id,transaction_id,title,amount_sen)
 select new.household_id,m.user_id,new.id,evt,new.actor_id,tx.id,tx.description,tx.amount_sen
 from public.household_members m where m.household_id=new.household_id and m.active and m.user_id<>new.actor_id
 on conflict(recipient_id,audit_id) do nothing;
 return new;
end $$;
revoke all on function zaimu_private.payment_inbox_event() from public,anon,authenticated;
create trigger payment_inbox_event after insert on public.audit_logs for each row execute function zaimu_private.payment_inbox_event();
