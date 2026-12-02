begin;
do $test$
declare h uuid;s uuid;a uuid:='00000000-0000-4000-8000-000000000161';b uuid:='00000000-0000-4000-8000-000000000162';o uuid:='00000000-0000-4000-8000-000000000163'; cat uuid; fund uuid; t uuid; d date:=(now() at time zone 'Asia/Kuala_Lumpur')::date; m date:=date_trunc('month',d)::date; r jsonb; r2 jsonb; ov jsonb; rep jsonb; denied boolean; total numeric; k int;
begin
 insert into public.households(name) values('Rollback UI4 fixture') returning id into h;
 insert into auth.users(id,email,aud,role) values(a,'ui4-a@example.invalid','authenticated','authenticated'),(b,'ui4-b@example.invalid','authenticated','authenticated'),(o,'ui4-o@example.invalid','authenticated','authenticated');
 insert into public.household_members(household_id,user_id,role) values(h,a,'admin'),(h,b,'member');
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',a::text,true);select public.open_uat_household(h) into s;execute 'reset role';
 select id into strict cat from public.categories where household_id=s and name='UAT only';
 select id into strict fund from public.funding_sources where household_id=s and owner_kind='joint';
 with c as (insert into public.commitments(household_id,category_id,name,frequency,amount_mode,expected_amount_sen,starts_on,due_day) select s,cat,'Pagination fixture '||i,'one_off','fixed',1000,d,extract(day from d)::int from generate_series(1,105) i returning id)
 insert into public.commitment_instances(household_id,commitment_id,period_start,due_on,amount_sen) select s,id,m,d,1000 from c;
 insert into public.assets(id,household_id,name,asset_type,warranty_until,road_tax_until,created_by) values(gen_random_uuid(),s,'Boundary fixture','car',d+6,d+7,a),(gen_random_uuid(),s,'Unknown fixture','car',null,d+6,a);
 insert into public.transactions(household_id,category_id,recorded_by,paid_by,kind,amount_sen,occurred_on,description,request_id) values(s,cat,a,a,'expense',1000,d,'Overfunded fixture',gen_random_uuid()) returning id into t;
 insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(s,t,fund,1200);
 insert into public.transactions(household_id,category_id,recorded_by,paid_by,kind,amount_sen,occurred_on,description,request_id) values(s,cat,a,a,'expense',1000,d,'Underfunded fixture',gen_random_uuid()) returning id into t;
 insert into public.contributions(household_id,transaction_id,funding_source_id,amount_sen) values(s,t,fund,400);
 execute 'set local role authenticated';perform set_config('request.jwt.claim.sub',b::text,true);
 r:=public.uat_bills_page(s,'Pagination fixture','unpaid','outstanding',0,100);r2:=public.uat_bills_page(s,'Pagination fixture','unpaid','outstanding',100,100);
 if r->>'matched_count'<>'105' or jsonb_array_length(r->'rows')<>100 or jsonb_array_length(r2->'rows')<>5 or r->'totals' is distinct from r2->'totals' or (r->>'total_count')::int<>107 then raise exception 'paging totals mismatch';end if;
 if exists(select 1 from jsonb_array_elements(r->'rows') x join jsonb_array_elements(r2->'rows') y on x->>'id'=y->>'id') then raise exception 'page overlap';end if;
 if (public.uat_bills_page(s,'%', 'all','due',0,25)->>'matched_count')::int<>0 then raise exception 'search wildcard';end if;
 denied:=false;begin perform public.uat_bills_page(s,'','all','due',0,101);exception when invalid_parameter_value then denied:=true;end;if not denied then raise exception 'bad limit';end if;
 ov:=public.uat_dashboard_overview_v2(s);
 for k in 0..3 loop
 r:=public.uat_calendar_page(s,(ov->'forecast'->k->>'days')::int,0,1);
 if ((r->'summary')-'prior_date_known_sen'::text) is distinct from (ov->'forecast'->k) then raise exception 'calendar dashboard mismatch';end if;
 end loop;
 r:=public.uat_calendar_page(s,7,0,100);
 if r->>'until'<>(d+6)::text or r->'summary'->>'noncash_reminder_count'<>'1' or r->'summary'->>'unknown_count'<>'1' then raise exception 'horizon warranty unknown mismatch';end if;
 rep:=public.uat_finance_report(s,m,d);
 select sum((x->>'amount_sen')::numeric) into total from jsonb_array_elements(rep->'contributions') x;
 if total<>2000 or rep->'summary'->>'funding_mismatch'<>'2' or (ov->'contribution'->>'cash_out_sen')::numeric<>total then raise exception 'contribution reconciliation mismatch';end if;
 if (select sum((x->>'amount_sen')::numeric) from jsonb_array_elements(rep->'contributions') x where x->>'owner_kind'='unallocated')<>1600 then raise exception 'unallocated mismatch';end if;
 if (select sum((x->>'amount_sen')::numeric) from jsonb_array_elements(ov->'contribution'->'owners') x where x->>'owner_kind'='unallocated')<>1600 then raise exception 'dashboard unallocated mismatch';end if;
 perform set_config('request.jwt.claim.sub',o::text,true);
 denied:=false;begin perform public.uat_bills_page(s);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'outsider bills';end if;
 denied:=false;begin perform public.uat_calendar_page(s);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'outsider calendar';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 denied:=false;begin perform public.uat_bills_page(h);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'parent bills';end if;
 execute 'reset role';
 if has_function_privilege('anon','public.uat_bills_page(uuid,text,text,text,integer,integer)','EXECUTE') or has_function_privilege('anon','public.uat_calendar_page(uuid,integer,integer,integer)','EXECUTE') then raise exception 'anonymous allowed';end if;
end $test$;
rollback;
select 'PASS UI4 paging, calendar horizons, funding reconciliation and access denial' result;
