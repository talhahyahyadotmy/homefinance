alter table public.shopping_lists add column revision bigint not null default 0;
create function zaimu_private.bump_shopping_revision() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
 update public.shopping_lists set revision=revision+1 where household_id=old.household_id and id=old.list_id;
 return old;
 end if;
 update public.shopping_lists set revision=revision+1 where household_id=new.household_id and id=new.list_id;
 return new;
end $$;
revoke all on function zaimu_private.bump_shopping_revision() from public,anon,authenticated;
create trigger shopping_item_revision after insert or update or delete on public.shopping_items for each row execute function zaimu_private.bump_shopping_revision();
create function zaimu_private.shopping_uat_guarded(p_household uuid,p_action text,p_list uuid,p_payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); rev bigint; paid uuid; expected bigint;
begin
 if a is null then raise exception 'Authentication required' using errcode='42501';end if;
 perform 1 from public.households where id=p_household and is_uat for update;
 if not found then raise exception 'UAT only' using errcode='42501';end if;
 perform 1 from public.household_members where household_id=p_household and user_id=a and active for share;
 if not found then raise exception 'Access denied' using errcode='42501';end if;
 if p_action='checkout' then
 select revision,transaction_id into rev,paid from public.shopping_lists where household_id=p_household and id=p_list;
 expected:=(p_payload->>'revision')::bigint;
 if paid is null and (expected is null or rev is distinct from expected) then raise exception 'Shopping list changed; reload before checkout' using errcode='22023';end if;
 end if;
 return zaimu_private.shopping_uat(p_household,p_action,p_list,p_payload);
end $$;
revoke all on function zaimu_private.shopping_uat_guarded(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function zaimu_private.shopping_uat_guarded(uuid,text,uuid,jsonb) to authenticated;
revoke execute on function zaimu_private.shopping_uat(uuid,text,uuid,jsonb) from authenticated;
create or replace function public.shopping_uat(p_household uuid,p_action text,p_list uuid,p_payload jsonb) returns uuid language plpgsql security invoker set search_path='' as $$
begin
 return zaimu_private.shopping_uat_guarded(p_household,p_action,p_list,p_payload);
end $$;
