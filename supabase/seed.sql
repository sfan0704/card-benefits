insert into catalog.issuers (id, slug, display_name)
values ('10000000-0000-0000-0000-000000000001', 'example-bank', 'Example Bank')
on conflict do nothing;

insert into catalog.catalog_packages (
  id,
  package_key,
  schema_version,
  package_kind,
  content_sha256,
  review_status,
  approved_on,
  imported_by,
  change_summary
)
values (
  '60000000-0000-0000-0000-000000000001',
  'example-bank.example-rewards-card.synthetic-2026-01',
  1,
  'synthetic_fixture',
  '1111111111111111111111111111111111111111111111111111111111111111',
  'approved',
  '2026-08-02',
  'database-seed',
  'Load one synthetic catalog package for isolation and versioning tests.'
)
on conflict do nothing;

insert into catalog.source_documents (
  id,
  source_key,
  source_kind,
  url,
  publisher,
  title,
  retrieved_on,
  content_sha256
)
values (
  '70000000-0000-0000-0000-000000000001',
  'synthetic-source',
  'synthetic_fixture',
  'https://example.invalid/card-benefits/synthetic-source',
  'Card Benefits test fixtures',
  'Synthetic catalog fixture',
  '2026-08-02',
  '0000000000000000000000000000000000000000000000000000000000000000'
)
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
  verified_at,
  catalog_package_id,
  next_verification_on
)
values (
  '30000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001',
  'synthetic-2026-01',
  '2026-01-01',
  95,
  'USD',
  'verified',
  '2026-08-02T00:00:00Z',
  '60000000-0000-0000-0000-000000000001',
  '2027-08-02'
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
  verified_at,
  catalog_package_id,
  next_verification_on,
  enrollment_required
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
  '2026-08-02T00:00:00Z',
  '60000000-0000-0000-0000-000000000001',
  '2027-08-02',
  false
)
on conflict do nothing;

insert into catalog.card_product_version_sources (
  card_product_version_id,
  source_document_id,
  catalog_package_id,
  locator,
  claim_summary
)
values (
  '30000000-0000-0000-0000-000000000001',
  '70000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-000000000001',
  'Synthetic fixture product section',
  'Supports the synthetic annual fee and effective date used by database tests.'
)
on conflict do nothing;

insert into catalog.benefit_version_sources (
  benefit_version_id,
  source_document_id,
  catalog_package_id,
  locator,
  claim_summary
)
values (
  '50000000-0000-0000-0000-000000000001',
  '70000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-000000000001',
  'Synthetic fixture benefit section',
  'Supports the synthetic monthly credit terms used by database tests.'
)
on conflict do nothing;

insert into catalog.publication_events (
  id,
  catalog_package_id,
  event_type,
  occurred_at,
  actor,
  details
)
values (
  '80000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-000000000001',
  'published',
  '2026-08-02T00:00:00Z',
  'database-seed',
  '{"environment":"test"}'::jsonb
)
on conflict do nothing;

select catalog.assert_package_complete('60000000-0000-0000-0000-000000000001');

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
