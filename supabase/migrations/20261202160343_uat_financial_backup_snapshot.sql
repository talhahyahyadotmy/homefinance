-- Consistent, read-only financial snapshot for the sandbox administrator.
-- Excludes Auth credentials, invitations, OAuth secrets and private access allowlist.
create function public.uat_backup_snapshot(p_household uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.households h join public.household_members m on m.household_id=h.id where h.id=p_household and h.is_uat and m.user_id=auth.uid() and m.active and m.role='admin') then raise exception 'Admin access required' using errcode='42501';end if;
 -- Notifications are recipient-private and membership RLS only exposes self.
 -- Do not misrepresent this as a full recovery snapshot.
 select jsonb_build_object('format','zaimu-uat-financial-snapshot-v1','created_at',now(),'currency','MYR','household_id',p_household,'tables',jsonb_build_object(
 'categories',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.categories x where x.household_id=p_household),
 'commitments',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.commitments x where x.household_id=p_household),
 'commitment_instances',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.commitment_instances x where x.household_id=p_household),
 'funding_sources',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.funding_sources x where x.household_id=p_household),
 'transactions',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.transactions x where x.household_id=p_household),
 'payment_allocations',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.payment_allocations x where x.household_id=p_household),
 'contributions',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.contributions x where x.household_id=p_household),
 'audit_logs',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.audit_logs x where x.household_id=p_household),
 'debt_accounts',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.debt_accounts x where x.household_id=p_household),
 'debt_settlements',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.debt_settlements x where x.household_id=p_household),
 'assets',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.assets x where x.household_id=p_household),
 'maintenance_services',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.maintenance_services x where x.household_id=p_household),
 'maintenance_items',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.maintenance_items x where x.household_id=p_household),
 'shopping_lists',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.shopping_lists x where x.household_id=p_household),
 'shopping_items',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.shopping_items x where x.household_id=p_household)
 )) into result;
 if octet_length(result::text)>15000000 then raise exception 'Snapshot exceeds size limit' using errcode='22023';end if;
 return result;
end $$;
revoke all on function public.uat_backup_snapshot(uuid) from public,anon,authenticated;
grant execute on function public.uat_backup_snapshot(uuid) to authenticated;