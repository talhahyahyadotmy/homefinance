-- V2.19: Allow household members (self) or household admin (any active member)
-- to update display_name across profiles, initial_access, and personal funding_sources.

create or replace function public.update_member_display_name(
  p_target_user_id uuid,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_hh uuid;
  v_role text;
  v_name text := trim(coalesce(p_display_name, ''));
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_target_user_id is null or length(v_name) < 1 or length(v_name) > 80 then
    raise exception 'Invalid display name' using errcode = '22023';
  end if;

  select m.household_id, m.role
  into v_hh, v_role
  from public.household_members m
  join public.households h on h.id = m.household_id
  where m.user_id = v_uid
    and m.active = true
    and h.is_uat = false
  limit 1;

  if v_hh is null then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if p_target_user_id <> v_uid and v_role <> 'admin' then
    raise exception 'Admin role required to rename another member' using errcode = '42501';
  end if;

  perform 1
  from public.household_members m
  where m.household_id = v_hh
    and m.user_id = p_target_user_id
    and m.active = true;

  if not found then
    raise exception 'Target member not found' using errcode = '22023';
  end if;

  insert into public.profiles (user_id, display_name)
  values (p_target_user_id, v_name)
  on conflict (user_id) do update
    set display_name = excluded.display_name;

  update zaimu_private.initial_access
  set display_name = v_name
  where household_id = v_hh
    and claimed_user_id = p_target_user_id;

  update public.funding_sources fs
  set name = 'Dana peribadi (' || v_name || ')'
  where fs.owner_kind = 'member'
    and fs.owner_user_id = p_target_user_id
    and fs.archived_at is null
    and (
      fs.household_id = v_hh
      or fs.household_id in (
        select h.id from public.households h where h.uat_parent_id = v_hh
      )
    );

  return jsonb_build_object(
    'ok', true,
    'user_id', p_target_user_id,
    'display_name', v_name
  );
end $$;

revoke all on function public.update_member_display_name(uuid, text) from public, anon, authenticated;
grant execute on function public.update_member_display_name(uuid, text) to authenticated;
