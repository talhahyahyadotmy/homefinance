-- V2.6: Delete mistakenly entered shopping items / lists (only while the list is NOT yet checked out).
-- Purchased lists stay immutable; their ledger transaction is managed from Perbelanjaan.

create or replace function zaimu_private.shopping_delete_uat(p_household uuid, p_kind text, p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  l public.shopping_lists%rowtype;
  i public.shopping_items%rowtype;
  items_before jsonb;
begin
  if a is null or p_household is null or p_id is null or p_kind is null or p_kind not in ('item', 'list') then
    raise exception 'Invalid request' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then raise exception 'UAT only' using errcode = '42501'; end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;

  if p_kind = 'item' then
    select * into i from public.shopping_items where household_id = p_household and id = p_id for update;
    if i.id is null then raise exception 'Item missing' using errcode = '22023'; end if;
    select * into l from public.shopping_lists where household_id = p_household and id = i.list_id for update;
    if l.transaction_id is not null then raise exception 'Purchased list immutable' using errcode = '22023'; end if;

    delete from public.shopping_items where household_id = p_household and id = p_id;
    insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data)
    values (p_household, a, 'shopping_item', p_id, 'purge', to_jsonb(i));
    return p_id;
  end if;

  select * into l from public.shopping_lists where household_id = p_household and id = p_id for update;
  if l.id is null then raise exception 'List missing' using errcode = '22023'; end if;
  if l.transaction_id is not null then raise exception 'Purchased list immutable' using errcode = '22023'; end if;

  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) into items_before
  from public.shopping_items s where s.household_id = p_household and s.list_id = p_id;

  delete from public.shopping_items where household_id = p_household and list_id = p_id;
  delete from public.shopping_lists where household_id = p_household and id = p_id;
  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data)
  values (p_household, a, 'shopping_list', p_id, 'purge', to_jsonb(l) || jsonb_build_object('items', items_before));
  return p_id;
end $$;

revoke all on function zaimu_private.shopping_delete_uat(uuid, text, uuid) from public, anon, authenticated;
grant execute on function zaimu_private.shopping_delete_uat(uuid, text, uuid) to authenticated;

create or replace function public.shopping_delete_uat(p_household uuid, p_kind text, p_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select zaimu_private.shopping_delete_uat(p_household, p_kind, p_id);
$$;
revoke all on function public.shopping_delete_uat(uuid, text, uuid) from public, anon;
grant execute on function public.shopping_delete_uat(uuid, text, uuid) to authenticated;
