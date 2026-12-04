-- V2.2: Expand canonical Malaysian family categories (incl. Skincare, Gajet, Makan Luar, Percutian),
-- add custom category creation RPC, and allow setting category on manual transactions.

create or replace function public.uat_ensure_family_categories(p_household uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_names text[] := array[
    'Perumahan',
    'Utiliti',
    'Pengangkutan',
    'Pendidikan & Anak',
    'Takaful & Kesihatan',
    'Barangan Dapur',
    'Makan Luar',
    'Penjagaan Diri & Skincare',
    'Gajet & Elektronik',
    'Servis & Aset',
    'Sumbangan Keluarga',
    'Percutian & Hiburan',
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
    if not exists (
      select 1 from public.categories
      where household_id = p_household and name = v_name and archived_at is null
    ) then
      insert into public.categories (household_id, name) values (p_household, v_name);
      v_added := v_added + 1;
    end if;
  end loop;

  return v_added;
end $$;

revoke all on function public.uat_ensure_family_categories(uuid) from public, anon, authenticated;
grant execute on function public.uat_ensure_family_categories(uuid) to authenticated;

-- Allow either active household member to add a custom family category (1..60 chars)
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

  select id into v_id
  from public.categories
  where household_id = p_household
    and lower(name) = lower(v_clean)
    and archived_at is null
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  insert into public.categories (household_id, name)
  values (p_household, v_clean)
  returning id into v_id;

  return v_id;
end $$;

revoke all on function public.uat_create_category(uuid, text) from public, anon, authenticated;
grant execute on function public.uat_create_category(uuid, text) to authenticated;

-- Allow active household members to assign/update category on a transaction in the same household
create or replace function public.uat_set_transaction_category(
  p_household uuid,
  p_transaction uuid,
  p_category uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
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

  if not exists (
    select 1 from public.categories
    where id = p_category and household_id = p_household and archived_at is null
  ) then
    raise exception 'Invalid category' using errcode = '22023';
  end if;

  update public.transactions
  set category_id = p_category
  where id = p_transaction
    and household_id = p_household
    and deleted_at is null;

  return found;
end $$;

revoke all on function public.uat_set_transaction_category(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.uat_set_transaction_category(uuid, uuid, uuid) to authenticated;
