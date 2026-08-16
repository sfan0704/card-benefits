begin;

-- Generated deterministically from compiler-test.example-card.2026-08.
-- catalog-package-sha256: cc254517e99e8be1cfd38e9630dfb873a8253650a5bd9b30a0c15c1075c100fd
-- reviewed-by: catalog-test-reviewer

insert into catalog.catalog_packages (
  id, package_key, schema_version, package_kind, content_sha256, review_status, approved_on, imported_by, change_summary
) values (
  '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid, 'compiler-test.example-card.2026-08', 2, 'production',
  'cc254517e99e8be1cfd38e9630dfb873a8253650a5bd9b30a0c15c1075c100fd', 'approved', date '2026-08-16',
  'catalog-test-publisher', 'Exercise deterministic, idempotent catalog publication in disposable tests.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.catalog_packages where id = '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid and package_key = 'compiler-test.example-card.2026-08' and schema_version = 2 and package_kind = 'production' and content_sha256 = 'cc254517e99e8be1cfd38e9630dfb873a8253650a5bd9b30a0c15c1075c100fd' and review_status = 'approved' and approved_on = date '2026-08-16' and imported_by = 'catalog-test-publisher' and change_summary = 'Exercise deterministic, idempotent catalog publication in disposable tests.') then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 package';
  end if;
end
$catalog_publication$;

insert into catalog.source_documents (
  id, source_key, source_kind, url, publisher, title, retrieved_on, content_sha256
) values (
  '274c8bf7-5c8c-5e31-8cec-8befc5d60f59'::uuid, 'compiler-test-product-page-2026-08', 'issuer_primary', 'https://issuer.example/cards/example-card',
  'Compiler Test Issuer', 'Example Card terms for compiler tests', date '2026-08-16', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.source_documents where id = '274c8bf7-5c8c-5e31-8cec-8befc5d60f59'::uuid and source_key = 'compiler-test-product-page-2026-08' and source_kind = 'issuer_primary' and url = 'https://issuer.example/cards/example-card' and publisher = 'Compiler Test Issuer' and title = 'Example Card terms for compiler tests' and retrieved_on = date '2026-08-16' and content_sha256 = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 source compiler-test-product-page-2026-08';
  end if;
end
$catalog_publication$;

insert into catalog.issuers (id, slug, display_name) values (
  'f4e7724c-efa9-5509-90f7-213956d3d3ec'::uuid, 'compiler-test-issuer', 'Compiler Test Issuer'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.issuers where id = 'f4e7724c-efa9-5509-90f7-213956d3d3ec'::uuid and slug = 'compiler-test-issuer' and display_name = 'Compiler Test Issuer') then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 issuer';
  end if;
end
$catalog_publication$;

insert into catalog.card_products (id, issuer_id, slug, display_name, network) values (
  '3894105b-0658-5754-bf9b-96b22e90582e'::uuid, 'f4e7724c-efa9-5509-90f7-213956d3d3ec'::uuid, 'compiler-test-issuer-example-card', 'Compiler''s Example Card', 'Test Network'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.card_products where id = '3894105b-0658-5754-bf9b-96b22e90582e'::uuid and issuer_id = 'f4e7724c-efa9-5509-90f7-213956d3d3ec'::uuid and slug = 'compiler-test-issuer-example-card' and display_name = 'Compiler''s Example Card' and network is not distinct from 'Test Network') then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 product';
  end if;
end
$catalog_publication$;

insert into catalog.card_product_versions (
  id, card_product_id, version_label, effective_from, effective_to, annual_fee, currency,
  verification_status, verified_at, catalog_package_id, cohort_key, next_verification_on
) values (
  '4a56b981-f272-533a-8407-d7fd2a55507a'::uuid, '3894105b-0658-5754-bf9b-96b22e90582e'::uuid, '2026-08',
  date '2026-08-01', null,
  '99'::numeric, 'USD',
  'verified', timestamptz '2026-08-16T00:00:00Z', '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid, 'public', date '2026-09-15'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.card_product_versions where id = '4a56b981-f272-533a-8407-d7fd2a55507a'::uuid and card_product_id = '3894105b-0658-5754-bf9b-96b22e90582e'::uuid and version_label = '2026-08' and effective_from = date '2026-08-01' and effective_to is not distinct from null and annual_fee = '99'::numeric and currency = 'USD' and verification_status = 'verified' and verified_at = timestamptz '2026-08-16T00:00:00Z' and catalog_package_id = '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid and cohort_key = 'public' and corrects_version_id is null and next_verification_on = date '2026-09-15' and superseded_at is null) then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 product version';
  end if;
end
$catalog_publication$;

insert into catalog.card_product_version_sources (
  card_product_version_id, source_document_id, catalog_package_id, locator, claim_summary
) values (
  '4a56b981-f272-533a-8407-d7fd2a55507a'::uuid, '274c8bf7-5c8c-5e31-8cec-8befc5d60f59'::uuid, '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid, 'Rates and fees section', 'Supports the test product''s identity, effective date, and annual fee.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.card_product_version_sources where card_product_version_id = '4a56b981-f272-533a-8407-d7fd2a55507a'::uuid and source_document_id = '274c8bf7-5c8c-5e31-8cec-8befc5d60f59'::uuid and locator = 'Rates and fees section' and catalog_package_id = '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid and claim_summary = 'Supports the test product''s identity, effective date, and annual fee.') then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 product citation compiler-test-product-page-2026-08/Rates and fees section';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_definitions (id, slug, display_name) values (
  '4ebb14cb-0298-539f-9492-669a54afab16'::uuid, 'compiler-test-issuer-example-card-monthly-credit', 'Monthly Test Credit'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_definitions where id = '4ebb14cb-0298-539f-9492-669a54afab16'::uuid and slug = 'compiler-test-issuer-example-card-monthly-credit' and display_name = 'Monthly Test Credit') then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 benefit monthly-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_versions (
  id, benefit_definition_id, version_label, effective_from, effective_to, allowance, unit, currency,
  schedule_kind, timezone, instructions, verification_status, verified_at, catalog_package_id,
  cohort_key, next_verification_on, enrollment_required, schedule_interval_months
) values (
  '23699213-4d07-5fbe-8471-a841d08e031d'::uuid, '4ebb14cb-0298-539f-9492-669a54afab16'::uuid, '2026-08',
  date '2026-08-01', null, '10'::numeric,
  'currency', 'USD', 'calendar_month',
  'America/New_York', 'Enroll, then use the eligible test service before each calendar month ends.', 'verified', timestamptz '2026-08-16T00:00:00Z',
  '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid, 'public', date '2026-09-15', true, null
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_versions where id = '23699213-4d07-5fbe-8471-a841d08e031d'::uuid and benefit_definition_id = '4ebb14cb-0298-539f-9492-669a54afab16'::uuid and version_label = '2026-08' and effective_from = date '2026-08-01' and effective_to is not distinct from null and allowance = '10'::numeric and unit = 'currency' and currency is not distinct from 'USD' and schedule_kind = 'calendar_month' and timezone = 'America/New_York' and instructions = 'Enroll, then use the eligible test service before each calendar month ends.' and verification_status = 'verified' and verified_at = timestamptz '2026-08-16T00:00:00Z' and catalog_package_id = '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid and cohort_key = 'public' and corrects_version_id is null and next_verification_on = date '2026-09-15' and enrollment_required = true and schedule_interval_months is not distinct from null and superseded_at is null) then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 benefit version monthly-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_version_sources (
  benefit_version_id, source_document_id, catalog_package_id, locator, claim_summary
) values (
  '23699213-4d07-5fbe-8471-a841d08e031d'::uuid, '274c8bf7-5c8c-5e31-8cec-8befc5d60f59'::uuid, '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid, 'Monthly credit section', 'Supports the test credit''s amount, cadence, enrollment rule, and instructions.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_version_sources where benefit_version_id = '23699213-4d07-5fbe-8471-a841d08e031d'::uuid and source_document_id = '274c8bf7-5c8c-5e31-8cec-8befc5d60f59'::uuid and locator = 'Monthly credit section' and catalog_package_id = '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid and claim_summary = 'Supports the test credit''s amount, cadence, enrollment rule, and instructions.') then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 benefit citation monthly-credit/compiler-test-product-page-2026-08/Monthly credit section';
  end if;
end
$catalog_publication$;

insert into catalog.product_version_benefits (
  card_product_version_id, benefit_definition_id, benefit_version_id
) values (
  '4a56b981-f272-533a-8407-d7fd2a55507a'::uuid, '4ebb14cb-0298-539f-9492-669a54afab16'::uuid, '23699213-4d07-5fbe-8471-a841d08e031d'::uuid
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.product_version_benefits where card_product_version_id = '4a56b981-f272-533a-8407-d7fd2a55507a'::uuid and benefit_definition_id = '4ebb14cb-0298-539f-9492-669a54afab16'::uuid and benefit_version_id = '23699213-4d07-5fbe-8471-a841d08e031d'::uuid) then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 benefit link monthly-credit';
  end if;
end
$catalog_publication$;

select catalog.assert_package_complete('7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid);

insert into catalog.publication_events (
  id, catalog_package_id, event_type, occurred_at, actor, details
) values (
  '4abdb366-1904-5d92-8fe6-fd0e8ba71c7c'::uuid, '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid, 'published', timestamptz '2026-08-16T00:00:00Z', 'catalog-test-publisher',
  jsonb_build_object('contentSha256', 'cc254517e99e8be1cfd38e9630dfb873a8253650a5bd9b30a0c15c1075c100fd', 'packageId', 'compiler-test.example-card.2026-08', 'reviewedBy', 'catalog-test-reviewer')
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.publication_events where id = '4abdb366-1904-5d92-8fe6-fd0e8ba71c7c'::uuid and catalog_package_id = '7a13c6fe-425e-58f9-b195-df0ae1391474'::uuid and event_type = 'published' and occurred_at = timestamptz '2026-08-16T00:00:00Z' and actor = 'catalog-test-publisher' and details = jsonb_build_object('contentSha256', 'cc254517e99e8be1cfd38e9630dfb873a8253650a5bd9b30a0c15c1075c100fd', 'packageId', 'compiler-test.example-card.2026-08', 'reviewedBy', 'catalog-test-reviewer')) then
    raise exception 'Catalog publication conflict: compiler-test.example-card.2026-08 publication event';
  end if;
end
$catalog_publication$;

commit;
