-- Internal operator-only rehearsal: existing synthetic sandbox, temporary tables, rollback.
-- Never run against real household records. Not an application restore endpoint.
begin;
set local search_path = public, pg_catalog;
do $rehearsal$
declare
  names text[] := array['categories','commitments','commitment_instances','funding_sources','transactions','payment_allocations','contributions','audit_logs','debt_accounts','debt_settlements','assets','maintenance_services','maintenance_items','shopping_lists','shopping_items'];
  h uuid; actor uuid; snap jsonb; t text; f record; actual jsonb; expected jsonb; total_rows bigint:=0; fk_count int:=0; active_total numeric; restored_total numeric; orphan_rejected boolean:=false;
begin
  select hh.id, hm.user_id into strict h,actor from public.households hh join public.household_members hm on hm.household_id=hh.id where hh.is_uat and hm.active and hm.role='admin';
  perform set_config('request.jwt.claim.sub',actor::text,true);
  execute 'set local role authenticated';
  select public.uat_backup_snapshot(h) into snap;
  execute 'reset role';
  if snap->>'format' is distinct from 'zaimu-uat-financial-snapshot-v1' or (snap->>'household_id')::uuid is distinct from h or snap->>'currency' is distinct from 'MYR' then raise exception 'Invalid snapshot metadata'; end if;
  create temporary table households (id uuid primary key) on commit drop;
  create temporary table household_members (household_id uuid not null references pg_temp.households(id),user_id uuid not null,primary key(household_id,user_id)) on commit drop;
  insert into pg_temp.households values(h);
  insert into pg_temp.household_members select household_id,user_id from public.household_members where household_id=h;
  foreach t in array names loop
    execute format('create temporary table %I (like public.%I including all) on commit drop',t,t);
    if jsonb_typeof(snap->'tables'->t) is distinct from 'array' then raise exception 'Missing snapshot table %',t; end if;
    execute format('insert into pg_temp.%I select * from jsonb_populate_recordset(null::public.%I,$1)',t,t) using snap->'tables'->t;
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)),''[]''::jsonb) from pg_temp.%I x',t) into actual;
    select coalesce(jsonb_agg(x order by x),'[]'::jsonb) into expected from jsonb_array_elements(snap->'tables'->t) x;
    if actual is distinct from expected then raise exception 'Row mismatch %',t; end if;
    total_rows:=total_rows+jsonb_array_length(expected);
    execute format('select count(*) from pg_temp.%I where household_id is distinct from $1',t) into restored_total using h;
    if restored_total<>0 then raise exception 'Foreign household in %',t; end if;
  end loop;
  for f in select c.relname as tab, con.conname, target.relname as target, pg_get_constraintdef(con.oid) as definition from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace join pg_class target on target.oid=con.confrelid join pg_namespace tn on tn.oid=target.relnamespace where n.nspname='public' and tn.nspname='public' and c.relname=any(names) and con.contype='f'
  loop
    if not (f.target=any(names) or f.target in ('households','household_members')) then raise exception 'Unmapped FK target %',f.target; end if;
    execute format('alter table pg_temp.%I add constraint %I %s',f.tab,f.conname,regexp_replace(f.definition,'REFERENCES (public\.)?','REFERENCES pg_temp.'));
    fk_count:=fk_count+1;
  end loop;
  select coalesce(sum(amount_sen),0) into active_total from public.transactions where household_id=h and deleted_at is null;
  select coalesce(sum(amount_sen),0) into restored_total from pg_temp.transactions where deleted_at is null;
  if active_total is distinct from restored_total then raise exception 'Active total mismatch'; end if;
  if not exists(select 1 from pg_temp.transactions) then raise exception 'Fixture has no transactions'; end if;
  begin
    update pg_temp.transactions set category_id='00000000-0000-4000-8000-000000000099' where id=(select id from pg_temp.transactions limit 1);
  exception when foreign_key_violation then orphan_rejected:=true; end;
  if not orphan_rejected then raise exception 'Orphan was not rejected'; end if;
  create temporary table rehearsal_result (tables_checked int,rows_restored bigint,foreign_keys_checked int,exact_row_match bool,active_total_match bool,orphan_rejected bool) on commit drop;
  insert into pg_temp.rehearsal_result values(cardinality(names),total_rows,fk_count,true,true,orphan_rejected);
end;
$rehearsal$;
select * from pg_temp.rehearsal_result;
rollback;
