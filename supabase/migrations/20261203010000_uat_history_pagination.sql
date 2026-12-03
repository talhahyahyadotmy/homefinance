-- Server-side paginated history and recycle bin reads for UAT transactions.
-- Ordering: active scope sorts by occurred_on desc, created_at desc, id desc;
-- deleted scope sorts by deleted_at desc, occurred_on desc, created_at desc, id desc.
create function public.uat_transactions_page(
  p_household uuid,
  p_scope text default 'active',
  p_kind text default 'all',
  p_offset integer default 0,
  p_limit integer default 25
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  r jsonb;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.households h
    join public.household_members m on m.household_id = h.id
    where h.id = p_household
      and h.is_uat
      and m.user_id = auth.uid()
      and m.active
  ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  if p_scope is null
    or p_scope not in ('active', 'deleted')
    or p_kind is null
    or p_kind not in (
      'all',
      'commitment_payment',
      'expense',
      'income',
      'debt_repayment',
      'receivable_collection'
    )
    or p_offset is null
    or p_offset < 0
    or p_limit is null
    or p_limit not between 1 and 100
  then
    raise exception 'Invalid page parameters' using errcode = '22023';
  end if;

  with filtered as materialized (
    select
      id,
      kind,
      description,
      occurred_on,
      created_at,
      amount_sen,
      personal_sen,
      revision,
      recorded_by,
      paid_by,
      deleted_at,
      protected_link,
      case
        when deleted_at is not null then deleted_at + interval '14 days'
        else null
      end as restore_expires_at
    from public.uat_transaction_manager
    where household_id = p_household
      and (
        (p_scope = 'active' and deleted_at is null)
        or (p_scope = 'deleted' and deleted_at is not null)
      )
      and (p_kind = 'all' or kind = p_kind)
  ),
  page as (
    select
      *,
      row_number() over (
        order by
          case when p_scope = 'deleted' then deleted_at end desc nulls last,
          occurred_on desc,
          created_at desc,
          id desc
      ) as position
    from filtered
    order by position
    offset p_offset
    limit p_limit
  )
  select jsonb_build_object(
    'version', 1,
    'scope', p_scope,
    'kind', p_kind,
    'offset', p_offset,
    'limit', p_limit,
    'total_count', (select count(*) from filtered),
    'rows', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', id,
            'kind', kind,
            'description', description,
            'occurred_on', occurred_on,
            'amount_sen', amount_sen::text,
            'personal_sen', personal_sen::text,
            'revision', revision,
            'recorded_by', recorded_by,
            'paid_by', paid_by,
            'deleted_at', deleted_at,
            'protected_link', protected_link,
            'restore_expires_at', restore_expires_at
          )
          order by position
        )
        from page
      ),
      '[]'::jsonb
    )
  ) into r;

  return r;
end $$;

revoke all on function public.uat_transactions_page(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.uat_transactions_page(uuid, text, text, integer, integer) to authenticated;
