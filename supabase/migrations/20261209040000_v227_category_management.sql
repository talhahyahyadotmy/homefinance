-- V2.27: Full category management (rename, archive/delete) and prevent uat_ensure_family_categories
-- from re-creating categories that the family explicitly deleted/archived.

create or replace function public.uat_ensure_family_categories(p_household uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_names text[] := array[
    'Barangan Dapur',
    'Makan Luar',
    'Utiliti',
    'Petrol & Tol',
    'Rumah & Sewa',
    'Kenderaan & Servis',
    'Anak & Pendidikan',
    'Takaful & Kesihatan',
    'Penjagaan Diri & Skincare',
    'Pakaian & Keluarga',
    'Gajet & Langganan',
    'Percutian & Riadah',
    'Sumbangan Keluarga',
    'Umum & Komitmen'
  ];
  v_name text;
  v_added integer := 0;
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

  foreach v_name in array v_names loop
    -- Check both active and archived rows so user-deleted categories are NOT re-created
    if not exists (
      select 1 from public.categories
      where household_id = p_household and lower(name) = lower(v_name)
    ) then
      insert into public.categories (household_id, name) values (p_household, v_name);
      v_added := v_added + 1;
    end if;
  end loop;

  return v_added;
end $$;

revoke all on function public.uat_ensure_family_categories(uuid) from public, anon, authenticated;
grant execute on function public.uat_ensure_family_categories(uuid) to authenticated;

create or replace function public.uat_create_category(p_household uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_id uuid;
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

  if length(v_clean) < 1 or length(v_clean) > 60 then
    raise exception 'Invalid category name' using errcode = '22023';
  end if;

  -- If active category already exists, return it
  select id into v_id
  from public.categories
  where household_id = p_household
    and lower(name) = lower(v_clean)
    and archived_at is null
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  -- If previously archived under the same name, restore it cleanly
  select id into v_id
  from public.categories
  where household_id = p_household
    and lower(name) = lower(v_clean)
    and archived_at is not null
  limit 1;

  if v_id is not null then
    update public.categories
    set archived_at = null, name = v_clean
    where household_id = p_household and id = v_id;
    return v_id;
  end if;

  insert into public.categories (household_id, name)
  values (p_household, v_clean)
  returning id into v_id;

  return v_id;
end $$;

revoke all on function public.uat_create_category(uuid, text) from public, anon, authenticated;
grant execute on function public.uat_create_category(uuid, text) to authenticated;

create or replace function public.uat_rename_category(
  p_household uuid,
  p_category_id uuid,
  p_new_name text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := regexp_replace(trim(coalesce(p_new_name, '')), '\s+', ' ', 'g');
  v_old_name text;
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

  if p_category_id is null or length(v_clean) < 1 or length(v_clean) > 60 then
    raise exception 'Nama kategori tidak sah' using errcode = '22023';
  end if;

  select name into v_old_name
  from public.categories
  where household_id = p_household and id = p_category_id and archived_at is null
  for update;

  if not found then
    raise exception 'Kategori tidak ditemui' using errcode = '22023';
  end if;

  if v_old_name = 'UAT only' then
    raise exception 'Kategori sistem tidak boleh diubah' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.categories
    where household_id = p_household
      and id <> p_category_id
      and archived_at is null
      and lower(name) = lower(v_clean)
  ) then
    raise exception 'Nama kategori ini sudah wujud' using errcode = '23505';
  end if;

  update public.categories
  set name = v_clean
  where household_id = p_household and id = p_category_id;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (
    p_household,
    v_uid,
    'category',
    p_category_id,
    'update',
    jsonb_build_object('name', v_old_name),
    jsonb_build_object('name', v_clean)
  );

  return true;
end $$;

revoke all on function public.uat_rename_category(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.uat_rename_category(uuid, uuid, text) to authenticated;

create or replace function public.uat_delete_category(
  p_household uuid,
  p_category_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_old_name text;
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

  select name into v_old_name
  from public.categories
  where household_id = p_household and id = p_category_id and archived_at is null
  for update;

  if not found then
    raise exception 'Kategori tidak ditemui' using errcode = '22023';
  end if;

  if v_old_name = 'UAT only' then
    raise exception 'Kategori sistem tidak boleh dipadam' using errcode = '22023';
  end if;

  -- Archive cleanly so historical transactions retain their label while hiding from all dropdowns
  update public.categories
  set archived_at = now()
  where household_id = p_household and id = p_category_id;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, before_data)
  values (
    p_household,
    v_uid,
    'category',
    p_category_id,
    'soft_delete',
    jsonb_build_object('name', v_old_name)
  );

  return true;
end $$;

revoke all on function public.uat_delete_category(uuid, uuid) from public, anon, authenticated;
grant execute on function public.uat_delete_category(uuid, uuid) to authenticated;

-- Fix delete_uat_debt_account audit_logs action ('delete' -> 'purge' to satisfy audit_logs_action_check)
create or replace function zaimu_private.delete_uat_debt_account(
  p_household uuid,
  p_debt_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_debt public.debt_accounts%rowtype;
  v_has_active_settlement boolean;
  v_has_active_credit_tx boolean;
begin
  if v_actor is null or p_household is null or p_debt_id is null then
    raise exception 'Invalid parameters' using errcode = '22023';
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

  select * into v_debt
  from public.debt_accounts
  where household_id = p_household and id = p_debt_id
  for update;
  if not found then
    raise exception 'Debt account not found' using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.debt_settlements s
    join public.transactions t
      on t.household_id = s.household_id
     and t.id = s.transaction_id
     and t.deleted_at is null
    where s.household_id = p_household
      and s.debt_id = p_debt_id
  ) into v_has_active_settlement;

  if v_has_active_settlement then
    raise exception 'Akaun hutang ini sudah mempunyai rekod bayaran aktif' using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.transactions t
    where t.household_id = p_household
      and t.credit_debt_id = p_debt_id
      and t.deleted_at is null
  ) into v_has_active_credit_tx;

  if v_has_active_credit_tx then
    raise exception 'Akaun ini dipautkan pada perbelanjaan kredit aktif' using errcode = '22023';
  end if;

  delete from public.debt_statement_reconciliations
  where household_id = p_household and debt_id = p_debt_id;

  delete from public.debt_settlements
  where household_id = p_household and debt_id = p_debt_id;

  update public.transactions
  set credit_debt_id = null
  where household_id = p_household
    and credit_debt_id = p_debt_id
    and deleted_at is not null;

  delete from public.debt_accounts
  where household_id = p_household and id = p_debt_id;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, before_data)
  values (
    p_household,
    v_actor,
    'debt_account',
    p_debt_id,
    'purge',
    jsonb_build_object(
      'name', v_debt.name,
      'direction', v_debt.direction,
      'opening_principal_sen', v_debt.opening_principal_sen
    )
  );

  return true;
end $$;

revoke all on function zaimu_private.delete_uat_debt_account(uuid, uuid) from public, anon, authenticated;
grant execute on function zaimu_private.delete_uat_debt_account(uuid, uuid) to authenticated;

