\set ON_ERROR_STOP on

insert into app_private.users (id)
values
  ('aa000000-0000-4000-8000-000000000001'),
  ('bb000000-0000-4000-8000-000000000002')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values
  ('aa000000-0000-4000-8000-000000000001', 'https://catalog-match.example/', 'catalog-user-a'),
  ('bb000000-0000-4000-8000-000000000002', 'https://catalog-match.example/', 'catalog-user-b')
on conflict do nothing;

insert into catalog.benefit_definitions (id, slug, display_name)
values
  ('41000000-0000-4000-8000-000000000001', 'catalog-test-quarterly', 'Catalog Test Quarterly'),
  ('41000000-0000-4000-8000-000000000002', 'catalog-test-half-year', 'Catalog Test Half-year'),
  ('41000000-0000-4000-8000-000000000003', 'catalog-test-annual', 'Catalog Test Annual'),
  ('41000000-0000-4000-8000-000000000004', 'catalog-test-cardmember', 'Catalog Test Cardmember'),
  ('41000000-0000-4000-8000-000000000005', 'catalog-test-one-time', 'Catalog Test One-time'),
  ('41000000-0000-4000-8000-000000000006', 'catalog-test-statement', 'Catalog Test Statement'),
  ('41000000-0000-4000-8000-000000000007', 'catalog-test-rolling', 'Catalog Test Rolling')
on conflict do nothing;

insert into catalog.benefit_versions (
  id,
  benefit_definition_id,
  version_label,
  effective_from,
  allowance,
  unit,
  currency,
  schedule_kind,
  timezone,
  instructions,
  verification_status,
  verified_at,
  catalog_package_id,
  next_verification_on,
  enrollment_required,
  schedule_interval_months
)
values
  (
    '51000000-0000-4000-8000-000000000001',
    '41000000-0000-4000-8000-000000000001',
    'catalog-test-2026', '2026-01-01', 30, 'currency', 'USD',
    'calendar_quarter', 'UTC', 'Quarterly test instructions.',
    'verified', '2026-08-01T00:00:00Z', '60000000-0000-0000-0000-000000000001',
    '2099-01-01', false, null
  ),
  (
    '51000000-0000-4000-8000-000000000002',
    '41000000-0000-4000-8000-000000000002',
    'catalog-test-2026', '2026-01-01', 60, 'currency', 'USD',
    'calendar_half_year', 'UTC', 'Half-year test instructions.',
    'verified', '2026-08-01T00:00:00Z', '60000000-0000-0000-0000-000000000001',
    '2099-01-01', false, null
  ),
  (
    '51000000-0000-4000-8000-000000000003',
    '41000000-0000-4000-8000-000000000003',
    'catalog-test-2026', '2026-01-01', 120, 'currency', 'USD',
    'calendar_year', 'UTC', 'Annual test instructions.',
    'verified', '2026-08-01T00:00:00Z', '60000000-0000-0000-0000-000000000001',
    '2099-01-01', false, null
  ),
  (
    '51000000-0000-4000-8000-000000000004',
    '41000000-0000-4000-8000-000000000004',
    'catalog-test-2026', '2026-01-01', 100, 'points', null,
    'cardmember_year', 'UTC', 'Cardmember-year test instructions.',
    'verified', '2026-08-01T00:00:00Z', '60000000-0000-0000-0000-000000000001',
    '2099-01-01', false, null
  ),
  (
    '51000000-0000-4000-8000-000000000005',
    '41000000-0000-4000-8000-000000000005',
    'catalog-test-2026', '2026-01-01', 1, 'uses', null,
    'one_time', 'UTC', 'One-time test instructions.',
    'verified', '2026-08-01T00:00:00Z', '60000000-0000-0000-0000-000000000001',
    '2099-01-01', false, null
  ),
  (
    '51000000-0000-4000-8000-000000000006',
    '41000000-0000-4000-8000-000000000006',
    'catalog-test-2026', '2026-01-01', 10, 'currency', 'USD',
    'statement_cycle', 'UTC', 'Statement-cycle setup is required.',
    'verified', '2026-08-01T00:00:00Z', '60000000-0000-0000-0000-000000000001',
    '2099-01-01', false, null
  ),
  (
    '51000000-0000-4000-8000-000000000007',
    '41000000-0000-4000-8000-000000000007',
    'catalog-test-2026', '2026-01-01', 1, 'uses', null,
    'rolling_window', 'UTC', 'Last-use setup is required.',
    'verified', '2026-08-01T00:00:00Z', '60000000-0000-0000-0000-000000000001',
    '2099-01-01', false, 6
  )
on conflict do nothing;

insert into catalog.benefit_version_sources (
  benefit_version_id,
  source_document_id,
  catalog_package_id,
  locator,
  claim_summary
)
values
  ('51000000-0000-4000-8000-000000000001', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Catalog match quarterly fixture', 'Supports quarterly period generation tests.'),
  ('51000000-0000-4000-8000-000000000002', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Catalog match half-year fixture', 'Supports half-year period generation tests.'),
  ('51000000-0000-4000-8000-000000000003', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Catalog match annual fixture', 'Supports annual period generation tests.'),
  ('51000000-0000-4000-8000-000000000004', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Catalog match cardmember fixture', 'Supports cardmember-year period generation tests.'),
  ('51000000-0000-4000-8000-000000000005', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Catalog match one-time fixture', 'Supports one-time period generation tests.'),
  ('51000000-0000-4000-8000-000000000006', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Catalog match statement fixture', 'Supports explicit statement-cycle setup tests.'),
  ('51000000-0000-4000-8000-000000000007', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 'Catalog match rolling fixture', 'Supports explicit rolling-window setup tests.')
on conflict do nothing;

insert into catalog.product_version_benefits (
  card_product_version_id,
  benefit_definition_id,
  benefit_version_id
)
values
  ('30000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000003', '41000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000001'),
  ('30000000-0000-0000-0000-000000000003', '41000000-0000-4000-8000-000000000002', '51000000-0000-4000-8000-000000000002'),
  ('30000000-0000-0000-0000-000000000003', '41000000-0000-4000-8000-000000000003', '51000000-0000-4000-8000-000000000003'),
  ('30000000-0000-0000-0000-000000000003', '41000000-0000-4000-8000-000000000004', '51000000-0000-4000-8000-000000000004'),
  ('30000000-0000-0000-0000-000000000003', '41000000-0000-4000-8000-000000000005', '51000000-0000-4000-8000-000000000005'),
  ('30000000-0000-0000-0000-000000000003', '41000000-0000-4000-8000-000000000006', '51000000-0000-4000-8000-000000000006'),
  ('30000000-0000-0000-0000-000000000003', '41000000-0000-4000-8000-000000000007', '51000000-0000-4000-8000-000000000007')
on conflict do nothing;

insert into catalog.card_products (id, issuer_id, slug, display_name, network)
values (
  '22000000-0000-4000-8000-000000000099',
  '10000000-0000-0000-0000-000000000001',
  'catalog-draft-card',
  'Catalog Draft Card',
  'Example Network'
)
on conflict do nothing;

insert into catalog.card_product_versions (
  id,
  card_product_id,
  version_label,
  effective_from,
  annual_fee,
  currency,
  verification_status,
  catalog_package_id
)
values (
  '32000000-0000-4000-8000-000000000099',
  '22000000-0000-4000-8000-000000000099',
  'draft-test',
  '2026-01-01',
  0,
  'USD',
  'draft',
  null
)
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://catalog-match.example/","sub":"catalog-user-a","role":"authenticated"}';

insert into app.user_cards (
  id,
  owner_user_id,
  card_product_id,
  private_issuer_name,
  private_product_name,
  nickname,
  opened_on,
  identification_source
)
values (
  'aa100000-0000-4000-8000-000000000001',
  app_private.current_owner_id(),
  null,
  'Unmatched issuer',
  'Unmatched product',
  'Catalog match card A',
  current_date - 400,
  'manual'
);

do $$
declare
  supported_product record;
begin
  select * into supported_product
  from app.list_supported_card_products()
  where card_product_id = '20000000-0000-0000-0000-000000000001';

  if supported_product.card_product_id is null
     or supported_product.issuer_name <> 'Example Bank'
     or supported_product.product_name <> 'Example Rewards Card'
     or supported_product.catalog_status <> 'verified'
     or supported_product.package_kind <> 'synthetic_fixture'
     or jsonb_array_length(supported_product.benefits) <> 8 then
    raise exception 'Supported catalog product projection is incomplete';
  end if;

  if exists (
    select 1
    from app.list_supported_card_products()
    where card_product_id = '22000000-0000-4000-8000-000000000099'
  ) then
    raise exception 'Draft catalog product was listed';
  end if;
end
$$;

do $$
begin
  begin
    perform app.confirm_current_user_card_product(
      'aa100000-0000-4000-8000-000000000001',
      '22000000-0000-4000-8000-000000000099'
    );
    raise exception 'Draft catalog product was confirmed';
  exception
    when check_violation then null;
  end;
end
$$;

do $$
declare
  confirmation record;
  status record;
  cardmember_period record;
begin
  select * into confirmation
  from app.confirm_current_user_card_product(
    'aa100000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001'
  );

  if confirmation.confirmed_card_product_id <> '20000000-0000-0000-0000-000000000001'
     or confirmation.assigned_version_id <> '30000000-0000-0000-0000-000000000003'
     or confirmation.generated_period_count <> 6
     or confirmation.setup_required_count <> 2 then
    raise exception 'Catalog confirmation receipt is incorrect';
  end if;

  if (select card_product_id from app.user_cards where id = 'aa100000-0000-4000-8000-000000000001')
       <> '20000000-0000-0000-0000-000000000001'
     or (select count(*) from app.card_term_assignments where user_card_id = 'aa100000-0000-4000-8000-000000000001') <> 1
     or (select count(*) from app.benefit_periods where user_card_id = 'aa100000-0000-4000-8000-000000000001') <> 6 then
    raise exception 'Catalog confirmation did not materialize the expected owner data';
  end if;

  if not exists (
    select 1
    from app.benefit_periods
    where user_card_id = 'aa100000-0000-4000-8000-000000000001'
      and benefit_version_id = '50000000-0000-0000-0000-000000000001'
      and starts_on = date_trunc('month', current_date)::date
      and ends_on = (date_trunc('month', current_date) + interval '1 month')::date
  ) or not exists (
    select 1
    from app.benefit_periods
    where user_card_id = 'aa100000-0000-4000-8000-000000000001'
      and benefit_version_id = '51000000-0000-4000-8000-000000000001'
      and starts_on = date_trunc('quarter', current_date)::date
      and ends_on = (date_trunc('quarter', current_date) + interval '3 months')::date
  ) or not exists (
    select 1
    from app.benefit_periods
    where user_card_id = 'aa100000-0000-4000-8000-000000000001'
      and benefit_version_id = '51000000-0000-4000-8000-000000000002'
      and starts_on = make_date(
        extract(year from current_date)::integer,
        case when extract(month from current_date)::integer <= 6 then 1 else 7 end,
        1
      )
  ) or not exists (
    select 1
    from app.benefit_periods
    where user_card_id = 'aa100000-0000-4000-8000-000000000001'
      and benefit_version_id = '51000000-0000-4000-8000-000000000003'
      and starts_on = make_date(extract(year from current_date)::integer, 1, 1)
  ) or not exists (
    select 1
    from app.benefit_periods
    where user_card_id = 'aa100000-0000-4000-8000-000000000001'
      and benefit_version_id = '51000000-0000-4000-8000-000000000005'
      and starts_on = '2026-01-01'
      and ends_on is null
  ) then
    raise exception 'Generated fixed periods have incorrect boundaries';
  end if;

  select * into cardmember_period
  from app.benefit_periods
  where user_card_id = 'aa100000-0000-4000-8000-000000000001'
    and benefit_version_id = '51000000-0000-4000-8000-000000000004';

  if cardmember_period.starts_on > current_date
     or cardmember_period.ends_on <= current_date then
    raise exception 'Cardmember-year period does not contain today';
  end if;

  if exists (
    select 1
    from app.benefit_periods
    where user_card_id = 'aa100000-0000-4000-8000-000000000001'
      and benefit_version_id in (
        '51000000-0000-4000-8000-000000000006',
        '51000000-0000-4000-8000-000000000007'
      )
  ) then
    raise exception 'Unsupported schedule was guessed';
  end if;

  select * into status
  from app.get_current_user_card_catalog_status('aa100000-0000-4000-8000-000000000001');

  if status.card_product_id <> '20000000-0000-0000-0000-000000000001'
     or status.assigned_version_id <> '30000000-0000-0000-0000-000000000003'
     or status.generated_period_count <> 6
     or status.setup_required_count <> 2 then
    raise exception 'Owner card catalog status is incorrect';
  end if;
end
$$;

select count(*)
from app.confirm_current_user_card_product(
  'aa100000-0000-4000-8000-000000000001',
  '20000000-0000-0000-0000-000000000001'
);

do $$
begin
  if (select count(*) from app.card_term_assignments where user_card_id = 'aa100000-0000-4000-8000-000000000001') <> 1
     or (select count(*) from app.benefit_periods where user_card_id = 'aa100000-0000-4000-8000-000000000001') <> 6 then
    raise exception 'Catalog confirmation is not idempotent';
  end if;
end
$$;

set request.jwt.claims = '{"iss":"https://catalog-match.example/","sub":"catalog-user-b","role":"authenticated"}';

do $$
begin
  begin
    perform app.confirm_current_user_card_product(
      'aa100000-0000-4000-8000-000000000001',
      '20000000-0000-0000-0000-000000000001'
    );
    raise exception 'User B confirmed User A card';
  exception
    when insufficient_privilege then null;
  end;

  if exists (
    select 1
    from app.get_current_user_card_catalog_status('aa100000-0000-4000-8000-000000000001')
  ) then
    raise exception 'User B can read User A catalog status';
  end if;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.list_supported_card_products()', 'EXECUTE')
     or has_function_privilege('anon', 'app.get_current_user_card_catalog_status(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'app.confirm_current_user_card_product(uuid,uuid)', 'EXECUTE') then
    raise exception 'Anonymous role can access catalog matching commands';
  end if;

  if exists (
    select 1
    from information_schema.parameters as parameter
    join information_schema.routines as routine
      using (specific_catalog, specific_schema, specific_name)
    where parameter.specific_schema = 'app'
      and routine.routine_name in (
        'list_supported_card_products',
        'get_current_user_card_catalog_status',
        'confirm_current_user_card_product'
      )
      and parameter.parameter_mode = 'IN'
      and parameter.parameter_name ilike '%owner%'
  ) then
    raise exception 'Catalog matching command accepts a caller-selected owner';
  end if;
end
$$;

select 'private catalog match command database tests passed' as result;
