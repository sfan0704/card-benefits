insert into catalog.issuers (id, slug, display_name)
values ('10000000-0000-0000-0000-000000000001', 'example-bank', 'Example Bank')
on conflict do nothing;

insert into catalog.card_products (id, issuer_id, slug, display_name, network)
values (
  '20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  'example-rewards-card',
  'Example Rewards Card',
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
  verified_at
)
values (
  '30000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001',
  'synthetic-2026-01',
  '2026-01-01',
  95,
  'USD',
  'verified',
  '2026-08-02T00:00:00Z'
)
on conflict do nothing;

insert into catalog.benefit_definitions (id, slug, display_name)
values (
  '40000000-0000-0000-0000-000000000001',
  'example-monthly-credit',
  'Example Monthly Credit'
)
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
  verified_at
)
values (
  '50000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000001',
  'synthetic-2026-01',
  '2026-01-01',
  25,
  'currency',
  'USD',
  'calendar_month',
  'America/New_York',
  'Use the eligible synthetic credit before the end of each calendar month.',
  'verified',
  '2026-08-02T00:00:00Z'
)
on conflict do nothing;

insert into catalog.product_version_benefits (
  card_product_version_id,
  benefit_definition_id,
  benefit_version_id
)
values (
  '30000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-000000000001'
)
on conflict do nothing;
