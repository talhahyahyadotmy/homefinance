-- V2.14: Audited Asset Metadata Editing (Roadtax, Takaful, Waranti, Odometer, Plate/Serial, Merchant, Name)
-- Enables household members to correct typos or renew Roadtax / Takaful / Waranti dates directly in Aset & Servis.

create or replace function zaimu_private.update_uat_asset_meta(
  p_household uuid,
  p_asset uuid,
  p_name text default null,
  p_km integer default null,
  p_road_tax date default null,
  p_insurance date default null,
  p_warranty date default null,
  p_plate_no text default null,
  p_serial_no text default null,
  p_merchant text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a uuid := auth.uid();
  oldrow public.assets%rowtype;
  newrow public.assets%rowtype;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_plate text := nullif(trim(coalesce(p_plate_no, '')), '');
  v_serial text := nullif(trim(coalesce(p_serial_no, '')), '');
  v_merchant text := nullif(trim(coalesce(p_merchant, '')), '');
begin
  if a is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_household is null
    or p_asset is null
    or (v_name is not null and length(v_name) > 120)
    or (p_km is not null and p_km not between 0 and 10000000)
    or (v_plate is not null and length(v_plate) > 40)
    or (v_serial is not null and length(v_serial) > 120)
    or (v_merchant is not null and length(v_merchant) > 120)
  then
    raise exception 'Invalid asset metadata' using errcode = '22023';
  end if;

  perform 1 from public.households where id = p_household and is_uat for share;
  if not found then
    raise exception 'UAT only' using errcode = '42501';
  end if;

  perform 1 from public.household_members where household_id = p_household and user_id = a and active for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into oldrow
  from public.assets
  where household_id = p_household and id = p_asset
  for update;
  if not found then
    raise exception 'Asset not found' using errcode = '22023';
  end if;

  update public.assets
  set
    name = coalesce(v_name, oldrow.name),
    odometer_km = p_km,
    road_tax_until = p_road_tax,
    insurance_until = p_insurance,
    warranty_until = p_warranty,
    plate_no = v_plate,
    serial_no = v_serial,
    merchant = v_merchant
  where household_id = p_household and id = p_asset
  returning * into newrow;

  insert into public.audit_logs (household_id, actor_id, entity_type, entity_id, action, before_data, after_data)
  values (p_household, a, 'asset', p_asset, 'update', to_jsonb(oldrow), to_jsonb(newrow));

  return newrow.id;
end $$;

revoke all on function zaimu_private.update_uat_asset_meta(uuid, uuid, text, integer, date, date, date, text, text, text) from public, anon, authenticated;
grant execute on function zaimu_private.update_uat_asset_meta(uuid, uuid, text, integer, date, date, date, text, text, text) to authenticated;

create or replace function public.update_uat_asset_meta(
  p_household uuid,
  p_asset uuid,
  p_name text default null,
  p_km integer default null,
  p_road_tax date default null,
  p_insurance date default null,
  p_warranty date default null,
  p_plate_no text default null,
  p_serial_no text default null,
  p_merchant text default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select zaimu_private.update_uat_asset_meta(
    p_household, p_asset, p_name, p_km, p_road_tax, p_insurance, p_warranty, p_plate_no, p_serial_no, p_merchant
  );
$$;

revoke all on function public.update_uat_asset_meta(uuid, uuid, text, integer, date, date, date, text, text, text) from public, anon, authenticated;
grant execute on function public.update_uat_asset_meta(uuid, uuid, text, integer, date, date, date, text, text, text) to authenticated;
