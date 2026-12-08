-- V2.18: Partner Split Funding RPC for Kongsi Dana (e.g., Talhah RM50 + Shahira RM40 in 1 transaction)
-- Moves p_partner_sen from the transaction's joint funding contribution to the partner's personal funding source
-- atomically while preserving total contributions == transactions.amount_sen.

create or replace function zaimu_private.uat_apply_partner_split(
  p_household uuid,
  p_transaction uuid,
  p_partner_user_id uuid,
  p_partner_sen bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_tx public.transactions%rowtype;
  v_joint_src uuid;
  v_partner_src uuid;
  v_joint_sen bigint;
begin
  if v_actor is null
    or p_household is null
    or p_transaction is null
    or p_partner_user_id is null
    or p_partner_sen is null
    or p_partner_sen <= 0
    or p_partner_sen > 1000000000000
  then
    raise exception 'Invalid partner split parameters' using errcode = '22023';
  end if;

  if p_partner_user_id = v_actor then
    raise exception 'Partner must be another household member' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for update;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members
  where household_id = p_household and user_id = v_actor and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  perform 1 from public.household_members
  where household_id = p_household and user_id = p_partner_user_id and active for share;
  if not found then
    raise exception 'Partner member not found' using errcode = '22023';
  end if;

  select * into v_tx
  from public.transactions
  where household_id = p_household and id = p_transaction and deleted_at is null
  for update;
  if not found then
    raise exception 'Transaction not found' using errcode = '22023';
  end if;

  select id into v_joint_src
  from public.funding_sources
  where household_id = p_household and owner_kind = 'joint' and archived_at is null
  limit 1;

  select id into v_partner_src
  from public.funding_sources
  where household_id = p_household
    and owner_kind = 'member'
    and owner_user_id = p_partner_user_id
    and archived_at is null
  limit 1;

  if v_joint_src is null or v_partner_src is null then
    raise exception 'Funding sources not ready for partner split' using errcode = '22023';
  end if;

  select amount_sen into v_joint_sen
  from public.contributions
  where household_id = p_household
    and transaction_id = p_transaction
    and funding_source_id = v_joint_src
  for update;

  if v_joint_sen is null or v_joint_sen < p_partner_sen then
    raise exception 'Partner split exceeds remaining joint share' using errcode = '22023';
  end if;

  if v_joint_sen = p_partner_sen then
    delete from public.contributions
    where household_id = p_household
      and transaction_id = p_transaction
      and funding_source_id = v_joint_src;
  else
    update public.contributions
    set amount_sen = v_joint_sen - p_partner_sen
    where household_id = p_household
      and transaction_id = p_transaction
      and funding_source_id = v_joint_src;
  end if;

  insert into public.contributions (household_id, transaction_id, funding_source_id, amount_sen)
  values (p_household, p_transaction, v_partner_src, p_partner_sen)
  on conflict (household_id, transaction_id, funding_source_id)
  do update set amount_sen = public.contributions.amount_sen + excluded.amount_sen;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, after_data)
  values (
    p_household,
    v_actor,
    'transaction',
    p_transaction,
    'update',
    jsonb_build_object(
      'partner_split_user_id', p_partner_user_id,
      'partner_split_sen', p_partner_sen
    )
  );

  return true;
end $$;

revoke all on function zaimu_private.uat_apply_partner_split(uuid, uuid, uuid, bigint) from public, anon, authenticated;
grant execute on function zaimu_private.uat_apply_partner_split(uuid, uuid, uuid, bigint) to authenticated;

create or replace function public.uat_apply_partner_split(
  p_household uuid,
  p_transaction uuid,
  p_partner_user_id uuid,
  p_partner_sen bigint
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.uat_apply_partner_split(p_household, p_transaction, p_partner_user_id, p_partner_sen);
$$;

revoke all on function public.uat_apply_partner_split(uuid, uuid, uuid, bigint) from public, anon, authenticated;
grant execute on function public.uat_apply_partner_split(uuid, uuid, uuid, bigint) to authenticated;
