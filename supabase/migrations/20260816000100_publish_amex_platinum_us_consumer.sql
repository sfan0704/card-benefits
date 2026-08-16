begin;

-- Generated deterministically from american-express.platinum-card-us-consumer.2025-09-18.
-- catalog-package-sha256: 54fc83252b2ae70311d930ea40b23ad919462ecc8d1d387d5412cf2a1c0286ec
-- reviewed-by: Shih-Hao Fan

insert into catalog.catalog_packages (
  id, package_key, schema_version, package_kind, content_sha256, review_status, approved_on, imported_by, change_summary
) values (
  '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'american-express.platinum-card-us-consumer.2025-09-18', 2, 'production',
  '54fc83252b2ae70311d930ea40b23ad919462ecc8d1d387d5412cf2a1c0286ec', 'approved', date '2026-08-16',
  'card-benefits-catalog-operator', 'Publish six fixed-allowance U.S. Consumer Platinum refresh credits. This package intentionally omits benefits with unresolved source conflicts, mixed cadence, variable amounts, or terms outside the current benefit-period model.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.catalog_packages where id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and package_key = 'american-express.platinum-card-us-consumer.2025-09-18' and schema_version = 2 and package_kind = 'production' and content_sha256 = '54fc83252b2ae70311d930ea40b23ad919462ecc8d1d387d5412cf2a1c0286ec' and review_status = 'approved' and approved_on = date '2026-08-16' and imported_by = 'card-benefits-catalog-operator' and change_summary = 'Publish six fixed-allowance U.S. Consumer Platinum refresh credits. This package intentionally omits benefits with unresolved source conflicts, mixed cadence, variable amounts, or terms outside the current benefit-period model.') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 package';
  end if;
end
$catalog_publication$;

insert into catalog.source_documents (
  id, source_key, source_kind, url, publisher, title, retrieved_on, content_sha256
) values (
  '8e3b4e4d-3aeb-5da7-89e5-774580810d09'::uuid, 'amex-platinum-2025-refresh-fact-sheet', 'issuer_primary', 'https://www.americanexpress.com/content/dam/amex/en-us/company/press-kits/platinum-refresh/U-S-Consumer-Platinum-Card-Fact-Sheet.pdf',
  'American Express', 'U.S. Consumer Platinum Card Fact Sheet', date '2026-08-16', '3f1f9a446de6bd6d76099ef110b127bc4a4a19f1adb0fb2a155c03e2e00f917a'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.source_documents where id = '8e3b4e4d-3aeb-5da7-89e5-774580810d09'::uuid and source_key = 'amex-platinum-2025-refresh-fact-sheet' and source_kind = 'issuer_primary' and url = 'https://www.americanexpress.com/content/dam/amex/en-us/company/press-kits/platinum-refresh/U-S-Consumer-Platinum-Card-Fact-Sheet.pdf' and publisher = 'American Express' and title = 'U.S. Consumer Platinum Card Fact Sheet' and retrieved_on = date '2026-08-16' and content_sha256 = '3f1f9a446de6bd6d76099ef110b127bc4a4a19f1adb0fb2a155c03e2e00f917a') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 source amex-platinum-2025-refresh-fact-sheet';
  end if;
end
$catalog_publication$;

insert into catalog.source_documents (
  id, source_key, source_kind, url, publisher, title, retrieved_on, content_sha256
) values (
  '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid, 'amex-platinum-benefit-terms-2026-08-16', 'issuer_legal_terms', 'https://global.americanexpress.com/card-benefits/terms/platinum',
  'American Express', 'Benefit Terms & Amex Assurance Disclosures — Platinum Card', date '2026-08-16', '3afcba8fd9d06fc1bbeaf3768c34303ef73aa2d92306374025cfe785cb3eaebc'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.source_documents where id = '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid and source_key = 'amex-platinum-benefit-terms-2026-08-16' and source_kind = 'issuer_legal_terms' and url = 'https://global.americanexpress.com/card-benefits/terms/platinum' and publisher = 'American Express' and title = 'Benefit Terms & Amex Assurance Disclosures — Platinum Card' and retrieved_on = date '2026-08-16' and content_sha256 = '3afcba8fd9d06fc1bbeaf3768c34303ef73aa2d92306374025cfe785cb3eaebc') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 source amex-platinum-benefit-terms-2026-08-16';
  end if;
end
$catalog_publication$;

insert into catalog.issuers (id, slug, display_name) values (
  'b788bb02-d0dc-5a14-b753-03ed0fcadff5'::uuid, 'american-express', 'American Express'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.issuers where id = 'b788bb02-d0dc-5a14-b753-03ed0fcadff5'::uuid and slug = 'american-express' and display_name = 'American Express') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 issuer';
  end if;
end
$catalog_publication$;

insert into catalog.card_products (id, issuer_id, slug, display_name, network) values (
  'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid, 'b788bb02-d0dc-5a14-b753-03ed0fcadff5'::uuid, 'american-express-platinum-card-us-consumer', 'The Platinum Card®', 'American Express'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.card_products where id = 'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid and issuer_id = 'b788bb02-d0dc-5a14-b753-03ed0fcadff5'::uuid and slug = 'american-express-platinum-card-us-consumer' and display_name = 'The Platinum Card®' and network is not distinct from 'American Express') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 product';
  end if;
end
$catalog_publication$;

insert into catalog.card_product_versions (
  id, card_product_id, version_label, effective_from, effective_to, annual_fee, currency,
  verification_status, verified_at, catalog_package_id, cohort_key, next_verification_on
) values (
  '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid, 'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid, '2025-refresh-us-consumer',
  date '2025-09-18', null,
  '895'::numeric, 'USD',
  'verified', timestamptz '2026-08-16T00:00:00Z', '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'public', date '2026-09-15'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.card_product_versions where id = '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid and card_product_id = 'bbac3b88-3d98-5748-8de9-be255c7b86ab'::uuid and version_label = '2025-refresh-us-consumer' and effective_from = date '2025-09-18' and effective_to is not distinct from null and annual_fee = '895'::numeric and currency = 'USD' and verification_status = 'verified' and verified_at = timestamptz '2026-08-16T00:00:00Z' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and cohort_key = 'public' and corrects_version_id is null and next_verification_on = date '2026-09-15' and superseded_at is null) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 product version';
  end if;
end
$catalog_publication$;

insert into catalog.card_product_version_sources (
  card_product_version_id, source_document_id, catalog_package_id, locator, claim_summary
) values (
  '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid, '8e3b4e4d-3aeb-5da7-89e5-774580810d09'::uuid, '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'U.S. Consumer Platinum Card overview and annual-fee sections', 'Supports the U.S. consumer Platinum product identity, September 18, 2025 refresh date, and $895 annual fee.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.card_product_version_sources where card_product_version_id = '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid and source_document_id = '8e3b4e4d-3aeb-5da7-89e5-774580810d09'::uuid and locator = 'U.S. Consumer Platinum Card overview and annual-fee sections' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and claim_summary = 'Supports the U.S. consumer Platinum product identity, September 18, 2025 refresh date, and $895 annual fee.') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 product citation amex-platinum-2025-refresh-fact-sheet/U.S. Consumer Platinum Card overview and annual-fee sections';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_definitions (id, slug, display_name) values (
  'e41ca434-e803-585f-be72-3d231f9d05e5'::uuid, 'american-express-platinum-card-us-consumer-digital-entertainment-credit', '$300 Digital Entertainment Credit'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_definitions where id = 'e41ca434-e803-585f-be72-3d231f9d05e5'::uuid and slug = 'american-express-platinum-card-us-consumer-digital-entertainment-credit' and display_name = '$300 Digital Entertainment Credit') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit digital-entertainment-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_versions (
  id, benefit_definition_id, version_label, effective_from, effective_to, allowance, unit, currency,
  schedule_kind, timezone, instructions, verification_status, verified_at, catalog_package_id,
  cohort_key, next_verification_on, enrollment_required, schedule_interval_months
) values (
  '3ca42afa-5b74-565d-b335-17f5798116ac'::uuid, 'e41ca434-e803-585f-be72-3d231f9d05e5'::uuid, '2025-refresh-us-consumer',
  date '2025-09-18', null, '25'::numeric,
  'currency', 'USD', 'calendar_month',
  'America/New_York', 'Enroll through American Express, then pay participating digital-entertainment partners directly with an eligible Card. The Card Account can receive up to $25 in statement credits each month.', 'verified', timestamptz '2026-08-16T00:00:00Z',
  '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'public', date '2026-09-15', true, null
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_versions where id = '3ca42afa-5b74-565d-b335-17f5798116ac'::uuid and benefit_definition_id = 'e41ca434-e803-585f-be72-3d231f9d05e5'::uuid and version_label = '2025-refresh-us-consumer' and effective_from = date '2025-09-18' and effective_to is not distinct from null and allowance = '25'::numeric and unit = 'currency' and currency is not distinct from 'USD' and schedule_kind = 'calendar_month' and timezone = 'America/New_York' and instructions = 'Enroll through American Express, then pay participating digital-entertainment partners directly with an eligible Card. The Card Account can receive up to $25 in statement credits each month.' and verification_status = 'verified' and verified_at = timestamptz '2026-08-16T00:00:00Z' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and cohort_key = 'public' and corrects_version_id is null and next_verification_on = date '2026-09-15' and enrollment_required = true and schedule_interval_months is not distinct from null and superseded_at is null) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit version digital-entertainment-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_version_sources (
  benefit_version_id, source_document_id, catalog_package_id, locator, claim_summary
) values (
  '3ca42afa-5b74-565d-b335-17f5798116ac'::uuid, '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid, '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, '$300 Digital Entertainment Credit terms', 'Supports enrollment, the $25 monthly allowance, and direct purchases from participating partners.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_version_sources where benefit_version_id = '3ca42afa-5b74-565d-b335-17f5798116ac'::uuid and source_document_id = '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid and locator = '$300 Digital Entertainment Credit terms' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and claim_summary = 'Supports enrollment, the $25 monthly allowance, and direct purchases from participating partners.') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit citation digital-entertainment-credit/amex-platinum-benefit-terms-2026-08-16/$300 Digital Entertainment Credit terms';
  end if;
end
$catalog_publication$;

insert into catalog.product_version_benefits (
  card_product_version_id, benefit_definition_id, benefit_version_id
) values (
  '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid, 'e41ca434-e803-585f-be72-3d231f9d05e5'::uuid, '3ca42afa-5b74-565d-b335-17f5798116ac'::uuid
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.product_version_benefits where card_product_version_id = '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid and benefit_definition_id = 'e41ca434-e803-585f-be72-3d231f9d05e5'::uuid and benefit_version_id = '3ca42afa-5b74-565d-b335-17f5798116ac'::uuid) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit link digital-entertainment-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_definitions (id, slug, display_name) values (
  'b084b799-7253-5fff-ab33-42836db4f6f2'::uuid, 'american-express-platinum-card-us-consumer-hotel-credit', '$600 Hotel Credit'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_definitions where id = 'b084b799-7253-5fff-ab33-42836db4f6f2'::uuid and slug = 'american-express-platinum-card-us-consumer-hotel-credit' and display_name = '$600 Hotel Credit') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit hotel-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_versions (
  id, benefit_definition_id, version_label, effective_from, effective_to, allowance, unit, currency,
  schedule_kind, timezone, instructions, verification_status, verified_at, catalog_package_id,
  cohort_key, next_verification_on, enrollment_required, schedule_interval_months
) values (
  '6661e282-dac0-55ba-ab38-19473dcb36eb'::uuid, 'b084b799-7253-5fff-ab33-42836db4f6f2'::uuid, '2025-refresh-us-consumer',
  date '2025-09-18', null, '300'::numeric,
  'currency', 'USD', 'calendar_half_year',
  'America/New_York', 'Use an eligible Card for a qualifying prepaid Fine Hotels + Resorts® or The Hotel Collection booking through American Express Travel. The $300 periods are January through June and July through December; The Hotel Collection requires a two-night minimum.', 'verified', timestamptz '2026-08-16T00:00:00Z',
  '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'public', date '2026-09-15', false, null
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_versions where id = '6661e282-dac0-55ba-ab38-19473dcb36eb'::uuid and benefit_definition_id = 'b084b799-7253-5fff-ab33-42836db4f6f2'::uuid and version_label = '2025-refresh-us-consumer' and effective_from = date '2025-09-18' and effective_to is not distinct from null and allowance = '300'::numeric and unit = 'currency' and currency is not distinct from 'USD' and schedule_kind = 'calendar_half_year' and timezone = 'America/New_York' and instructions = 'Use an eligible Card for a qualifying prepaid Fine Hotels + Resorts® or The Hotel Collection booking through American Express Travel. The $300 periods are January through June and July through December; The Hotel Collection requires a two-night minimum.' and verification_status = 'verified' and verified_at = timestamptz '2026-08-16T00:00:00Z' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and cohort_key = 'public' and corrects_version_id is null and next_verification_on = date '2026-09-15' and enrollment_required = false and schedule_interval_months is not distinct from null and superseded_at is null) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit version hotel-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_version_sources (
  benefit_version_id, source_document_id, catalog_package_id, locator, claim_summary
) values (
  '6661e282-dac0-55ba-ab38-19473dcb36eb'::uuid, '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid, '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, '$600 Hotel Credit terms', 'Supports the $300 January–June and $300 July–December allowances and eligible prepaid Amex Travel booking rules.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_version_sources where benefit_version_id = '6661e282-dac0-55ba-ab38-19473dcb36eb'::uuid and source_document_id = '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid and locator = '$600 Hotel Credit terms' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and claim_summary = 'Supports the $300 January–June and $300 July–December allowances and eligible prepaid Amex Travel booking rules.') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit citation hotel-credit/amex-platinum-benefit-terms-2026-08-16/$600 Hotel Credit terms';
  end if;
end
$catalog_publication$;

insert into catalog.product_version_benefits (
  card_product_version_id, benefit_definition_id, benefit_version_id
) values (
  '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid, 'b084b799-7253-5fff-ab33-42836db4f6f2'::uuid, '6661e282-dac0-55ba-ab38-19473dcb36eb'::uuid
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.product_version_benefits where card_product_version_id = '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid and benefit_definition_id = 'b084b799-7253-5fff-ab33-42836db4f6f2'::uuid and benefit_version_id = '6661e282-dac0-55ba-ab38-19473dcb36eb'::uuid) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit link hotel-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_definitions (id, slug, display_name) values (
  '10b338d1-96e7-5c00-b4c7-083671de3ff9'::uuid, 'american-express-platinum-card-us-consumer-lululemon-credit', '$300 lululemon Credit'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_definitions where id = '10b338d1-96e7-5c00-b4c7-083671de3ff9'::uuid and slug = 'american-express-platinum-card-us-consumer-lululemon-credit' and display_name = '$300 lululemon Credit') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit lululemon-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_versions (
  id, benefit_definition_id, version_label, effective_from, effective_to, allowance, unit, currency,
  schedule_kind, timezone, instructions, verification_status, verified_at, catalog_package_id,
  cohort_key, next_verification_on, enrollment_required, schedule_interval_months
) values (
  'b80855bd-4693-51bc-b13d-3388928ec4e7'::uuid, '10b338d1-96e7-5c00-b4c7-083671de3ff9'::uuid, '2025-refresh-us-consumer',
  date '2025-09-18', null, '75'::numeric,
  'currency', 'USD', 'calendar_quarter',
  'America/New_York', 'Enroll through American Express, then use an eligible Card for qualifying purchases directly from eligible U.S. lululemon stores, the U.S. website, or the app. The Card Account can receive up to $75 each quarter.', 'verified', timestamptz '2026-08-16T00:00:00Z',
  '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'public', date '2026-09-15', true, null
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_versions where id = 'b80855bd-4693-51bc-b13d-3388928ec4e7'::uuid and benefit_definition_id = '10b338d1-96e7-5c00-b4c7-083671de3ff9'::uuid and version_label = '2025-refresh-us-consumer' and effective_from = date '2025-09-18' and effective_to is not distinct from null and allowance = '75'::numeric and unit = 'currency' and currency is not distinct from 'USD' and schedule_kind = 'calendar_quarter' and timezone = 'America/New_York' and instructions = 'Enroll through American Express, then use an eligible Card for qualifying purchases directly from eligible U.S. lululemon stores, the U.S. website, or the app. The Card Account can receive up to $75 each quarter.' and verification_status = 'verified' and verified_at = timestamptz '2026-08-16T00:00:00Z' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and cohort_key = 'public' and corrects_version_id is null and next_verification_on = date '2026-09-15' and enrollment_required = true and schedule_interval_months is not distinct from null and superseded_at is null) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit version lululemon-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_version_sources (
  benefit_version_id, source_document_id, catalog_package_id, locator, claim_summary
) values (
  'b80855bd-4693-51bc-b13d-3388928ec4e7'::uuid, '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid, '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, '$300 lululemon Credit terms', 'Supports enrollment, the $75 quarterly allowance, and direct eligible U.S. lululemon purchases.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_version_sources where benefit_version_id = 'b80855bd-4693-51bc-b13d-3388928ec4e7'::uuid and source_document_id = '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid and locator = '$300 lululemon Credit terms' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and claim_summary = 'Supports enrollment, the $75 quarterly allowance, and direct eligible U.S. lululemon purchases.') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit citation lululemon-credit/amex-platinum-benefit-terms-2026-08-16/$300 lululemon Credit terms';
  end if;
end
$catalog_publication$;

insert into catalog.product_version_benefits (
  card_product_version_id, benefit_definition_id, benefit_version_id
) values (
  '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid, '10b338d1-96e7-5c00-b4c7-083671de3ff9'::uuid, 'b80855bd-4693-51bc-b13d-3388928ec4e7'::uuid
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.product_version_benefits where card_product_version_id = '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid and benefit_definition_id = '10b338d1-96e7-5c00-b4c7-083671de3ff9'::uuid and benefit_version_id = 'b80855bd-4693-51bc-b13d-3388928ec4e7'::uuid) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit link lululemon-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_definitions (id, slug, display_name) values (
  'b19f2009-7922-5d43-8ee9-b39948359b92'::uuid, 'american-express-platinum-card-us-consumer-oura-ring-credit', '$200 Oura Ring Credit'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_definitions where id = 'b19f2009-7922-5d43-8ee9-b39948359b92'::uuid and slug = 'american-express-platinum-card-us-consumer-oura-ring-credit' and display_name = '$200 Oura Ring Credit') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit oura-ring-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_versions (
  id, benefit_definition_id, version_label, effective_from, effective_to, allowance, unit, currency,
  schedule_kind, timezone, instructions, verification_status, verified_at, catalog_package_id,
  cohort_key, next_verification_on, enrollment_required, schedule_interval_months
) values (
  '1d53f68b-0ca5-513c-96f2-7363e7a845b0'::uuid, 'b19f2009-7922-5d43-8ee9-b39948359b92'::uuid, '2025-refresh-us-consumer',
  date '2025-09-18', null, '200'::numeric,
  'currency', 'USD', 'calendar_year',
  'America/New_York', 'Enroll through American Express, then use an eligible Card for an eligible Oura Ring purchase directly at the U.S. Ouraring.com site. The Card Account can receive up to $200 each calendar year.', 'verified', timestamptz '2026-08-16T00:00:00Z',
  '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'public', date '2026-09-15', true, null
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_versions where id = '1d53f68b-0ca5-513c-96f2-7363e7a845b0'::uuid and benefit_definition_id = 'b19f2009-7922-5d43-8ee9-b39948359b92'::uuid and version_label = '2025-refresh-us-consumer' and effective_from = date '2025-09-18' and effective_to is not distinct from null and allowance = '200'::numeric and unit = 'currency' and currency is not distinct from 'USD' and schedule_kind = 'calendar_year' and timezone = 'America/New_York' and instructions = 'Enroll through American Express, then use an eligible Card for an eligible Oura Ring purchase directly at the U.S. Ouraring.com site. The Card Account can receive up to $200 each calendar year.' and verification_status = 'verified' and verified_at = timestamptz '2026-08-16T00:00:00Z' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and cohort_key = 'public' and corrects_version_id is null and next_verification_on = date '2026-09-15' and enrollment_required = true and schedule_interval_months is not distinct from null and superseded_at is null) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit version oura-ring-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_version_sources (
  benefit_version_id, source_document_id, catalog_package_id, locator, claim_summary
) values (
  '1d53f68b-0ca5-513c-96f2-7363e7a845b0'::uuid, '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid, '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, '$200 Oura Ring Credit terms', 'Supports enrollment, the $200 calendar-year allowance, and eligible direct Oura Ring purchases.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_version_sources where benefit_version_id = '1d53f68b-0ca5-513c-96f2-7363e7a845b0'::uuid and source_document_id = '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid and locator = '$200 Oura Ring Credit terms' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and claim_summary = 'Supports enrollment, the $200 calendar-year allowance, and eligible direct Oura Ring purchases.') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit citation oura-ring-credit/amex-platinum-benefit-terms-2026-08-16/$200 Oura Ring Credit terms';
  end if;
end
$catalog_publication$;

insert into catalog.product_version_benefits (
  card_product_version_id, benefit_definition_id, benefit_version_id
) values (
  '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid, 'b19f2009-7922-5d43-8ee9-b39948359b92'::uuid, '1d53f68b-0ca5-513c-96f2-7363e7a845b0'::uuid
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.product_version_benefits where card_product_version_id = '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid and benefit_definition_id = 'b19f2009-7922-5d43-8ee9-b39948359b92'::uuid and benefit_version_id = '1d53f68b-0ca5-513c-96f2-7363e7a845b0'::uuid) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit link oura-ring-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_definitions (id, slug, display_name) values (
  'd33a3b33-cf76-5df4-9fc9-7c6f6510641a'::uuid, 'american-express-platinum-card-us-consumer-resy-credit', '$400 Resy Credit'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_definitions where id = 'd33a3b33-cf76-5df4-9fc9-7c6f6510641a'::uuid and slug = 'american-express-platinum-card-us-consumer-resy-credit' and display_name = '$400 Resy Credit') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit resy-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_versions (
  id, benefit_definition_id, version_label, effective_from, effective_to, allowance, unit, currency,
  schedule_kind, timezone, instructions, verification_status, verified_at, catalog_package_id,
  cohort_key, next_verification_on, enrollment_required, schedule_interval_months
) values (
  '17545303-2cb8-5717-91c9-4824a6bf9787'::uuid, 'd33a3b33-cf76-5df4-9fc9-7c6f6510641a'::uuid, '2025-refresh-us-consumer',
  date '2025-09-18', null, '100'::numeric,
  'currency', 'USD', 'calendar_quarter',
  'America/New_York', 'Enroll through American Express, then use an eligible Card for qualifying U.S. Resy purchases. The Card Account can receive up to $100 in statement credits each quarter.', 'verified', timestamptz '2026-08-16T00:00:00Z',
  '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'public', date '2026-09-15', true, null
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_versions where id = '17545303-2cb8-5717-91c9-4824a6bf9787'::uuid and benefit_definition_id = 'd33a3b33-cf76-5df4-9fc9-7c6f6510641a'::uuid and version_label = '2025-refresh-us-consumer' and effective_from = date '2025-09-18' and effective_to is not distinct from null and allowance = '100'::numeric and unit = 'currency' and currency is not distinct from 'USD' and schedule_kind = 'calendar_quarter' and timezone = 'America/New_York' and instructions = 'Enroll through American Express, then use an eligible Card for qualifying U.S. Resy purchases. The Card Account can receive up to $100 in statement credits each quarter.' and verification_status = 'verified' and verified_at = timestamptz '2026-08-16T00:00:00Z' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and cohort_key = 'public' and corrects_version_id is null and next_verification_on = date '2026-09-15' and enrollment_required = true and schedule_interval_months is not distinct from null and superseded_at is null) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit version resy-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_version_sources (
  benefit_version_id, source_document_id, catalog_package_id, locator, claim_summary
) values (
  '17545303-2cb8-5717-91c9-4824a6bf9787'::uuid, '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid, '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, '$400 Resy Credit terms', 'Supports enrollment, the $100 quarterly allowance, and qualifying U.S. Resy purchases.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_version_sources where benefit_version_id = '17545303-2cb8-5717-91c9-4824a6bf9787'::uuid and source_document_id = '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid and locator = '$400 Resy Credit terms' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and claim_summary = 'Supports enrollment, the $100 quarterly allowance, and qualifying U.S. Resy purchases.') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit citation resy-credit/amex-platinum-benefit-terms-2026-08-16/$400 Resy Credit terms';
  end if;
end
$catalog_publication$;

insert into catalog.product_version_benefits (
  card_product_version_id, benefit_definition_id, benefit_version_id
) values (
  '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid, 'd33a3b33-cf76-5df4-9fc9-7c6f6510641a'::uuid, '17545303-2cb8-5717-91c9-4824a6bf9787'::uuid
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.product_version_benefits where card_product_version_id = '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid and benefit_definition_id = 'd33a3b33-cf76-5df4-9fc9-7c6f6510641a'::uuid and benefit_version_id = '17545303-2cb8-5717-91c9-4824a6bf9787'::uuid) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit link resy-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_definitions (id, slug, display_name) values (
  'ab9a1985-7f04-590e-9d7f-36432edaa518'::uuid, 'american-express-platinum-card-us-consumer-uber-one-credit', '$120 Uber One Credit'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_definitions where id = 'ab9a1985-7f04-590e-9d7f-36432edaa518'::uuid and slug = 'american-express-platinum-card-us-consumer-uber-one-credit' and display_name = '$120 Uber One Credit') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit uber-one-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_versions (
  id, benefit_definition_id, version_label, effective_from, effective_to, allowance, unit, currency,
  schedule_kind, timezone, instructions, verification_status, verified_at, catalog_package_id,
  cohort_key, next_verification_on, enrollment_required, schedule_interval_months
) values (
  'e3f048f4-02b5-5b64-a7d7-6b070d40bb7c'::uuid, 'ab9a1985-7f04-590e-9d7f-36432edaa518'::uuid, '2025-refresh-us-consumer',
  date '2025-09-18', null, '120'::numeric,
  'currency', 'USD', 'calendar_year',
  'America/New_York', 'Use the eligible Card as the direct payment method for an auto-renewing U.S. Uber One membership and keep Uber Cash off for the membership charge. The Card Account can receive up to $120 each calendar year.', 'verified', timestamptz '2026-08-16T00:00:00Z',
  '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'public', date '2026-09-15', false, null
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_versions where id = 'e3f048f4-02b5-5b64-a7d7-6b070d40bb7c'::uuid and benefit_definition_id = 'ab9a1985-7f04-590e-9d7f-36432edaa518'::uuid and version_label = '2025-refresh-us-consumer' and effective_from = date '2025-09-18' and effective_to is not distinct from null and allowance = '120'::numeric and unit = 'currency' and currency is not distinct from 'USD' and schedule_kind = 'calendar_year' and timezone = 'America/New_York' and instructions = 'Use the eligible Card as the direct payment method for an auto-renewing U.S. Uber One membership and keep Uber Cash off for the membership charge. The Card Account can receive up to $120 each calendar year.' and verification_status = 'verified' and verified_at = timestamptz '2026-08-16T00:00:00Z' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and cohort_key = 'public' and corrects_version_id is null and next_verification_on = date '2026-09-15' and enrollment_required = false and schedule_interval_months is not distinct from null and superseded_at is null) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit version uber-one-credit';
  end if;
end
$catalog_publication$;

insert into catalog.benefit_version_sources (
  benefit_version_id, source_document_id, catalog_package_id, locator, claim_summary
) values (
  'e3f048f4-02b5-5b64-a7d7-6b070d40bb7c'::uuid, '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid, '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, '$120 Uber One Credit terms', 'Supports the $120 calendar-year allowance and the eligible direct-payment Uber One membership requirements.'
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.benefit_version_sources where benefit_version_id = 'e3f048f4-02b5-5b64-a7d7-6b070d40bb7c'::uuid and source_document_id = '8b1aaf46-6eed-55c5-8032-c5ee28702a24'::uuid and locator = '$120 Uber One Credit terms' and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and claim_summary = 'Supports the $120 calendar-year allowance and the eligible direct-payment Uber One membership requirements.') then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit citation uber-one-credit/amex-platinum-benefit-terms-2026-08-16/$120 Uber One Credit terms';
  end if;
end
$catalog_publication$;

insert into catalog.product_version_benefits (
  card_product_version_id, benefit_definition_id, benefit_version_id
) values (
  '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid, 'ab9a1985-7f04-590e-9d7f-36432edaa518'::uuid, 'e3f048f4-02b5-5b64-a7d7-6b070d40bb7c'::uuid
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.product_version_benefits where card_product_version_id = '97a2aed1-01bc-5545-acca-c94852b0d714'::uuid and benefit_definition_id = 'ab9a1985-7f04-590e-9d7f-36432edaa518'::uuid and benefit_version_id = 'e3f048f4-02b5-5b64-a7d7-6b070d40bb7c'::uuid) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 benefit link uber-one-credit';
  end if;
end
$catalog_publication$;

select catalog.assert_package_complete('0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid);

insert into catalog.publication_events (
  id, catalog_package_id, event_type, occurred_at, actor, details
) values (
  '92060ddd-c4b1-562b-9e23-4557a1716a33'::uuid, '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid, 'published', timestamptz '2026-08-16T00:00:00Z', 'card-benefits-catalog-operator',
  jsonb_build_object('contentSha256', '54fc83252b2ae70311d930ea40b23ad919462ecc8d1d387d5412cf2a1c0286ec', 'packageId', 'american-express.platinum-card-us-consumer.2025-09-18', 'reviewedBy', 'Shih-Hao Fan')
) on conflict do nothing;
do $catalog_publication$
begin
  if not exists (select 1 from catalog.publication_events where id = '92060ddd-c4b1-562b-9e23-4557a1716a33'::uuid and catalog_package_id = '0b3afe28-32cd-5c90-816e-3c03b0c328ab'::uuid and event_type = 'published' and occurred_at = timestamptz '2026-08-16T00:00:00Z' and actor = 'card-benefits-catalog-operator' and details = jsonb_build_object('contentSha256', '54fc83252b2ae70311d930ea40b23ad919462ecc8d1d387d5412cf2a1c0286ec', 'packageId', 'american-express.platinum-card-us-consumer.2025-09-18', 'reviewedBy', 'Shih-Hao Fan')) then
    raise exception 'Catalog publication conflict: american-express.platinum-card-us-consumer.2025-09-18 publication event';
  end if;
end
$catalog_publication$;

commit;
