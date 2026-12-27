\set ON_ERROR_STOP on

do $$
declare
  amex_package_id constant uuid := '0b3afe28-32cd-5c90-816e-3c03b0c328ab';
  amex_product_id constant uuid := 'bbac3b88-3d98-5748-8de9-be255c7b86ab';
  amex_version_id constant uuid := '97a2aed1-01bc-5545-acca-c94852b0d714';
begin
  perform catalog.assert_package_complete(amex_package_id);

  if not exists (
    select 1
    from catalog.catalog_packages
    where id = amex_package_id
      and package_key = 'american-express.platinum-card-us-consumer.2025-09-18'
      and package_kind = 'production'
      and review_status = 'approved'
      and content_sha256 = '54fc83252b2ae70311d930ea40b23ad919462ecc8d1d387d5412cf2a1c0286ec'
  ) then
    raise exception 'Reviewed Amex Platinum package metadata is incorrect';
  end if;

  if not exists (
    select 1
    from catalog.card_product_versions
    where id = amex_version_id
      and card_product_id = amex_product_id
      and version_label = '2025-refresh-us-consumer'
      and effective_from = '2025-09-18'
      and effective_to is null
      and annual_fee = 895
      and currency = 'USD'
      and verification_status = 'verified'
      and next_verification_on = '2026-09-15'
  ) then
    raise exception 'Reviewed Amex Platinum product terms are incorrect';
  end if;

  if (
    select count(*)
    from catalog.product_version_benefits
    where card_product_version_id = amex_version_id
  ) <> 6 then
    raise exception 'Amex Platinum must publish exactly the six reviewed benefits';
  end if;

  if exists (
    with expected(benefit_slug, allowance, schedule_kind, enrollment_required) as (
      values
        ('american-express-platinum-card-us-consumer-digital-entertainment-credit', 25::numeric, 'calendar_month', true),
        ('american-express-platinum-card-us-consumer-hotel-credit', 300::numeric, 'calendar_half_year', false),
        ('american-express-platinum-card-us-consumer-lululemon-credit', 75::numeric, 'calendar_quarter', true),
        ('american-express-platinum-card-us-consumer-oura-ring-credit', 200::numeric, 'calendar_year', true),
        ('american-express-platinum-card-us-consumer-resy-credit', 100::numeric, 'calendar_quarter', true),
        ('american-express-platinum-card-us-consumer-uber-one-credit', 120::numeric, 'calendar_year', false)
    ),
    actual as (
      select
        benefit.slug as benefit_slug,
        version.id as benefit_version_id,
        version.allowance,
        version.schedule_kind,
        version.enrollment_required
      from catalog.product_version_benefits as link
      join catalog.benefit_definitions as benefit on benefit.id = link.benefit_definition_id
      join catalog.benefit_versions as version on version.id = link.benefit_version_id
      where link.card_product_version_id = amex_version_id
    )
    select 1
    from expected
    full join actual using (benefit_slug)
    where expected.allowance is null
       or actual.benefit_version_id is null
       or actual.allowance <> expected.allowance
       or actual.schedule_kind <> expected.schedule_kind
       or actual.enrollment_required <> expected.enrollment_required
  ) then
    raise exception 'Amex Platinum allowance, cadence, or enrollment terms are incorrect';
  end if;

  if (select count(*) from catalog.source_documents where id in (
        '8e3b4e4d-3aeb-5da7-89e5-774580810d09',
        '8b1aaf46-6eed-55c5-8032-c5ee28702a24'
      )) <> 2
     or (select count(*) from catalog.card_product_version_sources where catalog_package_id = amex_package_id) <> 1
     or (select count(*) from catalog.benefit_version_sources where catalog_package_id = amex_package_id) <> 6
     or (select count(*) from catalog.publication_events where catalog_package_id = amex_package_id and event_type = 'published') <> 1 then
    raise exception 'Amex Platinum evidence or publication history is incomplete';
  end if;
end
$$;

insert into app_private.users (id)
values ('cc000000-0000-4000-8000-000000000003')
on conflict do nothing;

insert into app_private.user_identities (owner_user_id, issuer, subject)
values ('cc000000-0000-4000-8000-000000000003', 'https://amex-catalog.example/', 'amex-catalog-user')
on conflict do nothing;

set role authenticated;
set request.jwt.claims = '{"iss":"https://amex-catalog.example/","sub":"amex-catalog-user","role":"authenticated"}';

do $$
declare
  amex_product record;
begin
  select * into amex_product
  from app.list_supported_card_products()
  where card_product_id = 'bbac3b88-3d98-5748-8de9-be255c7b86ab';

  if amex_product.card_product_id is null
     or amex_product.issuer_name <> 'American Express'
     or amex_product.product_name <> 'The Platinum Card®'
     or amex_product.annual_fee <> 895
     or amex_product.currency <> 'USD'
     or amex_product.catalog_status is distinct from (
       case when current_date <= date '2026-09-15' then 'verified' else 'stale' end
     )
     or amex_product.package_kind <> 'production'
     or jsonb_array_length(amex_product.benefits) <> 6 then
    raise exception 'Authenticated Amex Platinum catalog projection is incomplete';
  end if;
end
$$;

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
  'cc100000-0000-4000-8000-000000000003',
  app_private.current_owner_id(),
  null,
  'American Express',
  'Platinum Card',
  'Reviewed Amex catalog test',
  current_date - 300,
  'manual'
);

do $$
declare
  confirmation record;
begin
  select * into confirmation
  from app.confirm_current_user_card_product(
    'cc100000-0000-4000-8000-000000000003',
    'bbac3b88-3d98-5748-8de9-be255c7b86ab'
  );

  if confirmation.confirmed_card_product_id <> 'bbac3b88-3d98-5748-8de9-be255c7b86ab'
     or confirmation.assigned_version_id <> '97a2aed1-01bc-5545-acca-c94852b0d714'
     or confirmation.generated_period_count <> 6
     or confirmation.setup_required_count <> 0 then
    raise exception 'Amex Platinum confirmation receipt is incorrect';
  end if;

  if (select count(*) from app.card_term_assignments where user_card_id = 'cc100000-0000-4000-8000-000000000003') <> 1
     or (select count(*) from app.benefit_periods where user_card_id = 'cc100000-0000-4000-8000-000000000003') <> 6 then
    raise exception 'Amex Platinum confirmation did not create six current periods';
  end if;

  perform app.confirm_current_user_card_product(
    'cc100000-0000-4000-8000-000000000003',
    'bbac3b88-3d98-5748-8de9-be255c7b86ab'
  );

  if (select count(*) from app.card_term_assignments where user_card_id = 'cc100000-0000-4000-8000-000000000003') <> 1
     or (select count(*) from app.benefit_periods where user_card_id = 'cc100000-0000-4000-8000-000000000003') <> 6 then
    raise exception 'Amex Platinum confirmation is not idempotent';
  end if;
end
$$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'app.list_supported_card_products()', 'EXECUTE') then
    raise exception 'Anonymous role can list the real supported catalog';
  end if;
end
$$;

select 'reviewed Amex Platinum catalog database tests passed' as result;
