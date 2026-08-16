begin;

create unique index card_term_assignments_owner_card_version_start_unique
  on app.card_term_assignments (
    owner_user_id,
    user_card_id,
    card_product_version_id,
    effective_from
  );

create function app.list_supported_card_products()
returns table (
  card_product_id uuid,
  issuer_name text,
  product_name text,
  network text,
  card_product_version_id uuid,
  annual_fee numeric,
  currency text,
  catalog_status text,
  catalog_verified_on date,
  catalog_next_verification_on date,
  package_kind text,
  benefits jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  return query
  with current_product_versions as (
    select distinct on (product.id)
      product.id as product_id,
      issuer.display_name as issuer_display_name,
      product.display_name as product_display_name,
      product.network as product_network,
      product_version.id as version_id,
      product_version.annual_fee as version_annual_fee,
      product_version.currency as version_currency,
      product_version.verification_status as version_verification_status,
      product_version.verified_at as version_verified_at,
      product_version.next_verification_on as version_next_verification_on,
      package.package_kind as version_package_kind
    from catalog.card_products as product
    join catalog.issuers as issuer on issuer.id = product.issuer_id
    join catalog.card_product_versions as product_version
      on product_version.card_product_id = product.id
    join catalog.catalog_packages as package
      on package.id = product_version.catalog_package_id
     and package.review_status = 'approved'
    where product_version.verification_status in ('verified', 'stale')
      and product_version.superseded_at is null
      and product_version.effective_from <= current_date
      and (product_version.effective_to is null or product_version.effective_to > current_date)
    order by
      product.id,
      product_version.effective_from desc,
      product_version.recorded_at desc,
      product_version.id
  )
  select
    current_version.product_id,
    current_version.issuer_display_name,
    current_version.product_display_name,
    current_version.product_network,
    current_version.version_id,
    current_version.version_annual_fee,
    current_version.version_currency,
    case
      when current_version.version_verification_status = 'verified'
       and current_version.version_next_verification_on is not null
       and current_version.version_next_verification_on >= current_date
       and not exists (
         select 1
         from catalog.product_version_benefits as linked_benefit
         join catalog.benefit_versions as benefit_version
           on benefit_version.id = linked_benefit.benefit_version_id
         where linked_benefit.card_product_version_id = current_version.version_id
           and (
             benefit_version.verification_status <> 'verified'
             or benefit_version.next_verification_on is null
             or benefit_version.next_verification_on < current_date
           )
       ) then 'verified'
      else 'stale'
    end,
    (current_version.version_verified_at at time zone 'UTC')::date,
    current_version.version_next_verification_on,
    current_version.version_package_kind,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'benefitDefinitionId', benefit_definition.id,
          'benefitVersionId', benefit_version.id,
          'name', benefit_definition.display_name,
          'allowance', benefit_version.allowance,
          'unit', benefit_version.unit,
          'currency', benefit_version.currency,
          'scheduleKind', benefit_version.schedule_kind,
          'timezone', benefit_version.timezone,
          'instructions', benefit_version.instructions,
          'enrollmentRequired', benefit_version.enrollment_required,
          'generationStatus', case
            when benefit_version.schedule_kind = 'cardmember_year' then 'needs_opened_on'
            when benefit_version.schedule_kind = 'statement_cycle' then 'needs_statement_cycle'
            when benefit_version.schedule_kind = 'rolling_window' then 'needs_last_used'
            else 'ready'
          end
        )
        order by benefit_definition.display_name, benefit_version.id
      )
      from catalog.product_version_benefits as linked_benefit
      join catalog.benefit_definitions as benefit_definition
        on benefit_definition.id = linked_benefit.benefit_definition_id
      join catalog.benefit_versions as benefit_version
        on benefit_version.id = linked_benefit.benefit_version_id
      join catalog.catalog_packages as benefit_package
        on benefit_package.id = benefit_version.catalog_package_id
       and benefit_package.review_status = 'approved'
      where linked_benefit.card_product_version_id = current_version.version_id
        and benefit_version.verification_status in ('verified', 'stale')
        and benefit_version.superseded_at is null
        and benefit_version.effective_from <= current_date
        and (benefit_version.effective_to is null or benefit_version.effective_to > current_date)
    ), '[]'::jsonb)
  from current_product_versions as current_version
  order by
    current_version.issuer_display_name,
    current_version.product_display_name,
    current_version.product_id;
end
$$;

create function app.get_current_user_card_catalog_status(input_card_id uuid)
returns table (
  card_product_id uuid,
  assigned_version_id uuid,
  generated_period_count bigint,
  setup_required_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  return query
  select
    card.card_product_id,
    assignment.card_product_version_id,
    (
      select count(*)
      from app.benefit_periods as period
      where period.owner_user_id = owner_id
        and period.user_card_id = card.id
        and period.starts_on <= current_date
        and (period.ends_on is null or period.ends_on > current_date)
    ),
    case
      when assignment.card_product_version_id is null then 0::bigint
      else (
        select count(*)
        from catalog.product_version_benefits as linked_benefit
        join catalog.benefit_versions as benefit_version
          on benefit_version.id = linked_benefit.benefit_version_id
        join catalog.catalog_packages as benefit_package
          on benefit_package.id = benefit_version.catalog_package_id
         and benefit_package.review_status = 'approved'
        where linked_benefit.card_product_version_id = assignment.card_product_version_id
          and benefit_version.verification_status in ('verified', 'stale')
          and benefit_version.superseded_at is null
          and benefit_version.effective_from <= current_date
          and (benefit_version.effective_to is null or benefit_version.effective_to > current_date)
          and (
            benefit_version.schedule_kind in ('statement_cycle', 'rolling_window')
            or (benefit_version.schedule_kind = 'cardmember_year' and card.opened_on is null)
          )
      )
    end
  from app.user_cards as card
  left join lateral (
    select term.card_product_version_id
    from app.card_term_assignments as term
    where term.owner_user_id = owner_id
      and term.user_card_id = card.id
      and term.effective_from <= current_date
      and (term.effective_to is null or term.effective_to > current_date)
    order by term.effective_from desc, term.created_at desc, term.id
    limit 1
  ) as assignment on true
  where card.owner_user_id = owner_id
    and card.id = input_card_id;
end
$$;

create function app.confirm_current_user_card_product(
  input_card_id uuid,
  input_card_product_id uuid
)
returns table (
  confirmed_card_product_id uuid,
  assigned_version_id uuid,
  generated_period_count bigint,
  setup_required_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := app_private.current_owner_id();
  target_card app.user_cards%rowtype;
  selected_version catalog.card_product_versions%rowtype;
  benefit record;
  benefit_today date;
  schedule_start date;
  schedule_end date;
  period_start date;
  period_end date;
  anniversary_offset integer;
  setup_count bigint := 0;
  assignment_start date;
begin
  if owner_id is null then
    raise insufficient_privilege using message = 'Authenticated application user required';
  end if;

  select * into target_card
  from app.user_cards as card
  where card.owner_user_id = owner_id
    and card.id = input_card_id
    and card.lifecycle_status = 'active'
  for update;

  if not found then
    raise insufficient_privilege using message = 'Card is unavailable';
  end if;

  if target_card.card_product_id is not null
     and target_card.card_product_id <> input_card_product_id then
    raise check_violation using message = 'Product changes require a lifecycle review';
  end if;

  select product_version.* into selected_version
  from catalog.card_product_versions as product_version
  join catalog.catalog_packages as package
    on package.id = product_version.catalog_package_id
   and package.review_status = 'approved'
  where product_version.card_product_id = input_card_product_id
    and product_version.verification_status in ('verified', 'stale')
    and product_version.superseded_at is null
    and product_version.effective_from <= current_date
    and (product_version.effective_to is null or product_version.effective_to > current_date)
  order by product_version.effective_from desc, product_version.recorded_at desc, product_version.id
  limit 1;

  if not found then
    raise check_violation using message = 'Supported catalog product is unavailable';
  end if;

  update app.user_cards
  set card_product_id = input_card_product_id,
      updated_at = statement_timestamp()
  where owner_user_id = owner_id
    and id = target_card.id;

  assignment_start := greatest(
    selected_version.effective_from,
    coalesce(target_card.opened_on, selected_version.effective_from)
  );

  insert into app.card_term_assignments (
    owner_user_id,
    user_card_id,
    card_product_version_id,
    effective_from,
    effective_to,
    assignment_source
  )
  values (
    owner_id,
    target_card.id,
    selected_version.id,
    assignment_start,
    selected_version.effective_to,
    'user_confirmed'
  )
  on conflict (
    owner_user_id,
    user_card_id,
    card_product_version_id,
    effective_from
  ) do nothing;

  for benefit in
    select benefit_version.*
    from catalog.product_version_benefits as linked_benefit
    join catalog.benefit_versions as benefit_version
      on benefit_version.id = linked_benefit.benefit_version_id
    join catalog.catalog_packages as benefit_package
      on benefit_package.id = benefit_version.catalog_package_id
     and benefit_package.review_status = 'approved'
    where linked_benefit.card_product_version_id = selected_version.id
      and benefit_version.verification_status in ('verified', 'stale')
      and benefit_version.superseded_at is null
      and benefit_version.effective_from <= current_date
      and (benefit_version.effective_to is null or benefit_version.effective_to > current_date)
    order by benefit_version.id
  loop
    benefit_today := (statement_timestamp() at time zone benefit.timezone)::date;
    schedule_start := null;
    schedule_end := null;

    case benefit.schedule_kind
      when 'calendar_month' then
        schedule_start := date_trunc('month', benefit_today)::date;
        schedule_end := (schedule_start + interval '1 month')::date;
      when 'calendar_quarter' then
        schedule_start := date_trunc('quarter', benefit_today)::date;
        schedule_end := (schedule_start + interval '3 months')::date;
      when 'calendar_half_year' then
        schedule_start := make_date(
          extract(year from benefit_today)::integer,
          case when extract(month from benefit_today)::integer <= 6 then 1 else 7 end,
          1
        );
        schedule_end := (schedule_start + interval '6 months')::date;
      when 'calendar_year' then
        schedule_start := make_date(extract(year from benefit_today)::integer, 1, 1);
        schedule_end := (schedule_start + interval '1 year')::date;
      when 'cardmember_year' then
        if target_card.opened_on is null then
          setup_count := setup_count + 1;
          continue;
        end if;
        anniversary_offset := extract(year from benefit_today)::integer
          - extract(year from target_card.opened_on)::integer;
        schedule_start := (target_card.opened_on + make_interval(years => anniversary_offset))::date;
        if schedule_start > benefit_today then
          anniversary_offset := anniversary_offset - 1;
          schedule_start := (target_card.opened_on + make_interval(years => anniversary_offset))::date;
        end if;
        schedule_end := (target_card.opened_on + make_interval(years => anniversary_offset + 1))::date;
      when 'one_time' then
        schedule_start := greatest(
          benefit.effective_from,
          coalesce(target_card.opened_on, benefit.effective_from)
        );
        schedule_end := null;
      else
        setup_count := setup_count + 1;
        continue;
    end case;

    period_start := greatest(
      schedule_start,
      benefit.effective_from,
      coalesce(target_card.opened_on, schedule_start)
    );
    period_end := schedule_end;
    if period_end is not null and benefit.effective_to is not null then
      period_end := least(period_end, benefit.effective_to);
    end if;

    if period_start > benefit_today
       or (period_end is not null and period_end <= period_start) then
      setup_count := setup_count + 1;
      continue;
    end if;

    insert into app.benefit_periods (
      owner_user_id,
      user_card_id,
      benefit_version_id,
      starts_on,
      ends_on,
      allowance,
      unit,
      currency,
      timezone
    )
    values (
      owner_id,
      target_card.id,
      benefit.id,
      period_start,
      period_end,
      benefit.allowance,
      benefit.unit,
      benefit.currency,
      benefit.timezone
    )
    on conflict (owner_user_id, user_card_id, benefit_version_id, starts_on) do nothing;
  end loop;

  return query
  select
    input_card_product_id,
    selected_version.id,
    (
      select count(*)
      from app.benefit_periods as period
      where period.owner_user_id = owner_id
        and period.user_card_id = target_card.id
        and period.starts_on <= current_date
        and (period.ends_on is null or period.ends_on > current_date)
    ),
    setup_count;
end
$$;

revoke all on function app.list_supported_card_products() from public;
revoke all on function app.get_current_user_card_catalog_status(uuid) from public;
revoke all on function app.confirm_current_user_card_product(uuid, uuid) from public;

grant execute on function app.list_supported_card_products() to authenticated;
grant execute on function app.get_current_user_card_catalog_status(uuid) to authenticated;
grant execute on function app.confirm_current_user_card_product(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
