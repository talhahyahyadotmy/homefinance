-- V2.8: Allow editing commitment name and due date (syncing commitments.due_day + current commitment_instances.due_on)
-- Backward-compatible default args on update_uat_commitment_meta.

drop function if exists public.update_uat_commitment_meta(uuid, uuid, text, text, text);
drop function if exists zaimu_private.update_uat_commitment_meta(uuid, uuid, text, text, text);

create function zaimu_private.update_uat_commitment_meta(
  p_household uuid,
  p_commitment uuid,
  p_provider text default null,
  p_account_ref text default null,
  p_notes text default null,
  p_name text default null,
  p_due_on date default null,
  p_instance uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  oldrow public.commitments%rowtype;
  newrow public.commitments%rowtype;
  oldinst public.commitment_instances%rowtype;
  newinst public.commitment_instances%rowtype;
  v_provider text := nullif(trim(coalesce(p_provider, '')), '');
  v_account_ref text := nullif(trim(coalesce(p_account_ref, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_due_day smallint;
begin
  if a is null or p_household is null or p_commitment is null then
    raise exception 'Invalid request' using errcode = '22023';
  end if;

  if v_name is not null and length(v_name) > 120 then
    raise exception 'Invalid commitment name' using errcode = '22023';
  end if;
  if v_provider is not null and length(v_provider) > 120 then
    raise exception 'Invalid commitment provider' using errcode = '22023';
  end if;
  if v_account_ref is not null and length(v_account_ref) > 80 then
    raise exception 'Invalid account reference' using errcode = '22023';
  end if;
  if v_notes is not null and length(v_notes) > 300 then
    raise exception 'Invalid commitment notes' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into oldrow
  from public.commitments
  where household_id = p_household and id = p_commitment
  for update;
  if not found then
    raise exception 'Commitment missing' using errcode = '22023';
  end if;

  v_due_day := case when p_due_on is not null then extract(day from p_due_on)::smallint else oldrow.due_day end;

  update public.commitments
  set name = coalesce(v_name, name),
      due_day = v_due_day,
      provider = v_provider,
      account_ref = v_account_ref,
      notes = v_notes
  where household_id = p_household and id = p_commitment
  returning * into newrow;

  insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (p_household, a, 'commitment', p_commitment, 'update', to_jsonb(oldrow), to_jsonb(newrow));

  if p_instance is not null and p_due_on is not null then
    select * into oldinst
    from public.commitment_instances
    where household_id = p_household
      and id = p_instance
      and commitment_id = p_commitment
    for update;

    if found and oldinst.due_on is distinct from p_due_on then
      update public.commitment_instances
      set due_on = p_due_on
      where household_id = p_household and id = p_instance
      returning * into newinst;

      insert into public.audit_logs(household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
      values (p_household, a, 'commitment_instance', p_instance, 'update', to_jsonb(oldinst), to_jsonb(newinst));
    end if;
  end if;

  return p_commitment;
end $$;

revoke all on function zaimu_private.update_uat_commitment_meta(uuid, uuid, text, text, text, text, date, uuid) from public, anon, authenticated;
grant execute on function zaimu_private.update_uat_commitment_meta(uuid, uuid, text, text, text, text, date, uuid) to authenticated;

create function public.update_uat_commitment_meta(
  p_household uuid,
  p_commitment uuid,
  p_provider text default null,
  p_account_ref text default null,
  p_notes text default null,
  p_name text default null,
  p_due_on date default null,
  p_instance uuid default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.update_uat_commitment_meta(
    p_household, p_commitment, p_provider, p_account_ref, p_notes, p_name, p_due_on, p_instance
  );
$$;

revoke all on function public.update_uat_commitment_meta(uuid, uuid, text, text, text, text, date, uuid) from public, anon, authenticated;
grant execute on function public.update_uat_commitment_meta(uuid, uuid, text, text, text, text, date, uuid) to authenticated;
