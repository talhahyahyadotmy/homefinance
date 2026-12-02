-- Private onboarding allowlist. Actual household email addresses are provisioned separately.
create table zaimu_private.initial_access (
 email text primary key check(email=lower(trim(email))),
 household_id uuid not null references public.households(id),
 member_role text not null check(member_role in ('admin','member')),
 display_name text not null,
 enabled boolean not null default true,
 claimed_user_id uuid unique references auth.users(id),
 created_at timestamptz not null default now()
);
alter table zaimu_private.initial_access enable row level security;
revoke all on zaimu_private.initial_access from public,anon,authenticated;
grant usage on schema zaimu_private to supabase_auth_admin;
grant select on zaimu_private.initial_access to supabase_auth_admin;
create policy auth_admin_read_initial_access on zaimu_private.initial_access for select to supabase_auth_admin using (true);

create function public.zaimu_before_user_created(event jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if event->'user'->'app_metadata'->>'provider' = 'google'
 and exists(select 1 from zaimu_private.initial_access a where a.email=lower(trim(event->'user'->>'email')) and a.enabled and a.claimed_user_id is null)
 then return '{}'::jsonb; end if;
 return jsonb_build_object('error',jsonb_build_object('http_code',403,'message','Zaimu is invitation only.'));
end $$;
revoke all on function public.zaimu_before_user_created(jsonb) from public,anon,authenticated;
grant execute on function public.zaimu_before_user_created(jsonb) to supabase_auth_admin;

create function zaimu_private.claim_initial_membership()
returns uuid language plpgsql security definer set search_path='' as $$
declare
 v_actor uuid:=auth.uid();
 v_email text;
 v_access zaimu_private.initial_access%rowtype;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 -- Read trusted Auth records, not editable user metadata or caller-supplied email.
 select lower(trim(u.email)) into v_email from auth.users u
 where u.id=v_actor and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and u.raw_app_meta_data->>'provider'='google'
 and exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google'
 and lower(trim(i.identity_data->>'email'))=lower(trim(u.email))
 and i.identity_data->>'email_verified'='true');
 if v_email is null then raise exception 'Verified Google identity required' using errcode='42501'; end if;
 select * into v_access from zaimu_private.initial_access a where a.email=v_email and a.enabled for update;
 if not found or (v_access.claimed_user_id is not null and v_access.claimed_user_id<>v_actor) then raise exception 'Invitation required' using errcode='42501'; end if;
 if v_access.claimed_user_id is not null then
  if not exists(select 1 from public.household_members m where m.household_id=v_access.household_id and m.user_id=v_actor and m.active) then raise exception 'Membership inactive' using errcode='42501'; end if;
  return v_access.household_id;
 end if;
 insert into public.profiles(user_id,display_name) values(v_actor,v_access.display_name) on conflict(user_id) do nothing;
 insert into public.household_members(household_id,user_id,role) values(v_access.household_id,v_actor,v_access.member_role);
 update zaimu_private.initial_access set claimed_user_id=v_actor where email=v_email;
 return v_access.household_id;
end $$;
revoke all on function zaimu_private.claim_initial_membership() from public,anon,authenticated;
grant execute on function zaimu_private.claim_initial_membership() to authenticated;
create function public.claim_initial_membership() returns uuid language sql security invoker set search_path='' as $$
select zaimu_private.claim_initial_membership();
$$;
revoke all on function public.claim_initial_membership() from public,anon,authenticated;
grant execute on function public.claim_initial_membership() to authenticated;
