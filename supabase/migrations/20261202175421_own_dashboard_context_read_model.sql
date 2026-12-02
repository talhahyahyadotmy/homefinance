create or replace function public.own_uat_context()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with memberships as (
    select m.household_id,m.role from public.household_members m
    join public.households h on h.id=m.household_id
    where m.user_id=(select auth.uid()) and m.active and not h.is_uat
  )
  select case when (select count(*) from memberships)=1 then
    (select jsonb_build_object('household_id',m.household_id,'role',m.role,'sandbox_id',
      (select h.id from public.households h where h.uat_parent_id=m.household_id))
     from memberships m)
  else null end;
$$;
revoke all on function public.own_uat_context() from public,anon;
grant execute on function public.own_uat_context() to authenticated;

create or replace function public.own_dashboard_summary()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with membership as (select public.own_uat_context() as ctx)
  select case when ctx is null then null else jsonb_build_object(
    'household_id',ctx->>'household_id','role',ctx->>'role',
    'display_name',(select p.display_name from public.profiles p where p.user_id=(select auth.uid())),
    'household_name',(select h.name from public.households h where h.id=(ctx->>'household_id')::uuid),
    'category_count',(select count(*) from public.categories c where c.household_id=(ctx->>'household_id')::uuid and c.archived_at is null),
    'commitment_count',(select count(*) from public.commitment_instances i where i.household_id=(ctx->>'household_id')::uuid),
    'outstanding_sen',(select coalesce(sum(b.outstanding_sen),0)::text from public.commitment_balances b where b.household_id=(ctx->>'household_id')::uuid and b.outstanding_sen>0)
  ) end from membership;
$$;
revoke all on function public.own_dashboard_summary() from public,anon;
grant execute on function public.own_dashboard_summary() to authenticated;
