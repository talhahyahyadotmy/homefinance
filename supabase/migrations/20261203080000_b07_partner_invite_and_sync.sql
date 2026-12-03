-- B07: Admin-only Partner Invitation Flow + Auto-Sync Partner to Sandbox & Funding Source

-- 1. Upgrade claim_initial_membership() so Partner B is automatically added to any active
--    child sandbox household + receives their own Personal funding source immediately on first Google Sign-In.
create or replace function zaimu_private.claim_initial_membership()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_access zaimu_private.initial_access%rowtype;
  v_sandbox uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select lower(trim(u.email)) into v_email
  from auth.users u
  where u.id = v_actor
    and u.email_confirmed_at is not null
    and not coalesce(u.is_anonymous, false)
    and u.raw_app_meta_data->>'provider' = 'google'
    and exists (
      select 1 from auth.identities i
      where i.user_id = u.id
        and i.provider = 'google'
        and lower(trim(i.identity_data->>'email')) = lower(trim(u.email))
        and i.identity_data->>'email_verified' = 'true'
    );

  if v_email is null then
    raise exception 'Verified Google identity required' using errcode = '42501';
  end if;

  select * into v_access
  from zaimu_private.initial_access a
  where a.email = v_email and a.enabled
  for update;

  if not found or (v_access.claimed_user_id is not null and v_access.claimed_user_id <> v_actor) then
    raise exception 'Invitation required' using errcode = '42501';
  end if;

  if v_access.claimed_user_id is not null then
    if not exists (
      select 1 from public.household_members m
      where m.household_id = v_access.household_id
        and m.user_id = v_actor
        and m.active
    ) then
      raise exception 'Membership inactive' using errcode = '42501';
    end if;
  else
    insert into public.profiles (user_id, display_name)
    values (v_actor, v_access.display_name)
    on conflict (user_id) do update set display_name = excluded.display_name;

    insert into public.household_members (household_id, user_id, role)
    values (v_access.household_id, v_actor, v_access.member_role)
    on conflict (household_id, user_id) do nothing;

    update zaimu_private.initial_access
    set claimed_user_id = v_actor
    where email = v_email;
  end if;

  -- Auto-sync claimed member to child sandbox (if one exists) + create their Personal funding source
  select h.id into v_sandbox
  from public.households h
  where h.uat_parent_id = v_access.household_id
    and h.is_uat = true
  limit 1;

  if v_sandbox is not null then
    insert into public.household_members (household_id, user_id, role, active)
    values (v_sandbox, v_actor, v_access.member_role, true)
    on conflict (household_id, user_id) do update
      set active = true, role = excluded.role;

    if not exists (
      select 1 from public.funding_sources fs
      where fs.household_id = v_sandbox
        and fs.owner_kind = 'member'
        and fs.owner_user_id = v_actor
        and fs.archived_at is null
    ) then
      insert into public.funding_sources (household_id, name, owner_kind, owner_user_id)
      values (v_sandbox, 'Dana peribadi (' || v_access.display_name || ')', 'member', v_actor);
    end if;
  end if;

  return v_access.household_id;
end $$;

revoke all on function zaimu_private.claim_initial_membership() from public, anon, authenticated;
grant execute on function zaimu_private.claim_initial_membership() to authenticated;

-- 2. Admin-only RPC: List active family members and pending partner invite (strictly scoped to caller's household)
create or replace function public.admin_list_household_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_hh uuid;
  v_role text;
  v_hh_name text;
  v_members jsonb;
  v_pending jsonb;
  v_active_cnt integer;
  v_pending_cnt integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select m.household_id, m.role, h.name
  into v_hh, v_role, v_hh_name
  from public.household_members m
  join public.households h on h.id = m.household_id
  where m.user_id = v_uid
    and m.active = true
    and h.is_uat = false
  limit 1;

  if v_hh is null then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select count(*)::int into v_active_cnt
  from public.household_members m
  where m.household_id = v_hh and m.active = true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', m.user_id,
    'display_name', coalesce(nullif(trim(p.display_name), ''), 'Ahli Keluarga'),
    'role', m.role,
    'active', m.active,
    'is_self', (m.user_id = v_uid),
    'created_at', m.created_at
  ) order by (m.role = 'admin') desc, m.created_at asc), '[]'::jsonb)
  into v_members
  from public.household_members m
  left join public.profiles p on p.user_id = m.user_id
  where m.household_id = v_hh
    and m.active = true;

  if v_role = 'admin' then
    select count(*)::int into v_pending_cnt
    from zaimu_private.initial_access a
    where a.household_id = v_hh and a.enabled = true and a.claimed_user_id is null;

    select coalesce(jsonb_agg(jsonb_build_object(
      'email', a.email,
      'display_name', a.display_name,
      'role', a.member_role,
      'created_at', a.created_at
    ) order by a.created_at desc), '[]'::jsonb)
    into v_pending
    from zaimu_private.initial_access a
    where a.household_id = v_hh
      and a.enabled = true
      and a.claimed_user_id is null;
  else
    v_pending_cnt := 0;
    v_pending := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'household_id', v_hh,
    'household_name', v_hh_name,
    'caller_role', v_role,
    'max_members', 2,
    'can_invite_partner', (v_role = 'admin' and (v_active_cnt + v_pending_cnt) < 2),
    'members', v_members,
    'pending_invites', v_pending
  );
end $$;

revoke all on function public.admin_list_household_access() from public, anon, authenticated;
grant execute on function public.admin_list_household_access() to authenticated;

-- 3. Admin-only RPC: Invite Partner B (enforces 2-member household limit + Google-only email allowlist)
create or replace function public.admin_invite_partner(
  p_email text,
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
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_display_name, ''));
  v_active_cnt integer;
  v_pending_cnt integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select m.household_id into v_hh
  from public.household_members m
  join public.households h on h.id = m.household_id
  where m.user_id = v_uid
    and m.active = true
    and m.role = 'admin'
    and h.is_uat = false
  limit 1;

  if v_hh is null then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if v_email = '' or length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Invalid email address' using errcode = '22023';
  end if;

  if v_name = '' or length(v_name) > 80 then
    raise exception 'Invalid display name' using errcode = '22023';
  end if;

  -- Check if email already claimed or belongs to another household
  if exists (
    select 1 from zaimu_private.initial_access a
    where a.email = v_email and (a.claimed_user_id is not null or a.household_id <> v_hh)
  ) then
    raise exception 'Email already registered or invited' using errcode = '23505';
  end if;

  select count(*)::int into v_active_cnt
  from public.household_members m
  where m.household_id = v_hh and m.active = true;

  select count(*)::int into v_pending_cnt
  from zaimu_private.initial_access a
  where a.household_id = v_hh and a.enabled = true and a.claimed_user_id is null and a.email <> v_email;

  if (v_active_cnt + v_pending_cnt) >= 2 then
    raise exception 'Household limit reached (maximum 2 members)' using errcode = '22023';
  end if;

  insert into zaimu_private.initial_access (email, household_id, member_role, display_name, enabled)
  values (v_email, v_hh, 'member', v_name, true)
  on conflict (email) do update
    set display_name = excluded.display_name,
        enabled = true
    where zaimu_private.initial_access.household_id = v_hh
      and zaimu_private.initial_access.claimed_user_id is null;

  return jsonb_build_object('ok', true, 'email', v_email, 'display_name', v_name);
end $$;

revoke all on function public.admin_invite_partner(text, text) from public, anon, authenticated;
grant execute on function public.admin_invite_partner(text, text) to authenticated;

-- 4. Admin-only RPC: Cancel a pending (unclaimed) partner invitation
create or replace function public.admin_revoke_pending_invite(p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_hh uuid;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_deleted integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select m.household_id into v_hh
  from public.household_members m
  join public.households h on h.id = m.household_id
  where m.user_id = v_uid
    and m.active = true
    and m.role = 'admin'
    and h.is_uat = false
  limit 1;

  if v_hh is null then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  delete from zaimu_private.initial_access
  where household_id = v_hh
    and email = v_email
    and claimed_user_id is null;

  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end $$;

revoke all on function public.admin_revoke_pending_invite(text) from public, anon, authenticated;
grant execute on function public.admin_revoke_pending_invite(text) to authenticated;
