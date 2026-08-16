import { createHash } from "node:crypto";

import { catalogPackageDigest } from "./repository.ts";
import {
  assertCatalogPackagePublishable,
  type CatalogCitation,
  type CatalogSource,
  type ValidatedCatalogPackage,
} from "./validate-package.ts";

const UNSAFE_SQL_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function sqlText(value: string): string {
  if (UNSAFE_SQL_CONTROL.test(value)) throw new Error("Catalog publication text contains an unsafe control character");
  return `'${value.replaceAll("'", "''")}'`;
}

function sqlNullableText(value: string | null): string {
  return value === null ? "null" : sqlText(value);
}

function sqlDate(value: string): string {
  return `date ${sqlText(value)}`;
}

function sqlNullableDate(value: string | null): string {
  return value === null ? "null" : sqlDate(value);
}

function sqlTimestampForDate(value: string): string {
  return `timestamptz ${sqlText(`${value}T00:00:00Z`)}`;
}

function conflictCheck(table: string, condition: string, identity: string): string {
  return `do $catalog_publication$\nbegin\n  if not exists (select 1 from ${table} where ${condition}) then\n    raise exception ${sqlText(`Catalog publication conflict: ${identity}`)};\n  end if;\nend\n$catalog_publication$;`;
}

function uuidLiteral(value: string): string {
  return `${sqlText(value)}::uuid`;
}

export function stableCatalogUuid(scope: string, key: string): string {
  const digest = createHash("sha256")
    .update(`card-benefits/catalog-publication/v1/${scope}/${key}`, "utf8")
    .digest("hex")
    .slice(0, 32)
    .split("");
  digest[12] = "5";
  const variant = Number.parseInt(digest[16] ?? "0", 16);
  digest[16] = ((variant & 0x3) | 0x8).toString(16);
  const hex = digest.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function citationSql({
  citation,
  packageId,
  sourceId,
  versionId,
  citationTable,
  versionColumn,
  identity,
}: {
  citation: CatalogCitation;
  packageId: string;
  sourceId: string;
  versionId: string;
  citationTable: "catalog.card_product_version_sources" | "catalog.benefit_version_sources";
  versionColumn: "card_product_version_id" | "benefit_version_id";
  identity: string;
}): string {
  const versionUuid = uuidLiteral(versionId);
  const sourceUuid = uuidLiteral(sourceId);
  const packageUuid = uuidLiteral(packageId);
  return [
    `insert into ${citationTable} (`,
    `  ${versionColumn}, source_document_id, catalog_package_id, locator, claim_summary`,
    ") values (",
    `  ${versionUuid}, ${sourceUuid}, ${packageUuid}, ${sqlText(citation.locator)}, ${sqlText(citation.claimSummary)}`,
    ") on conflict do nothing;",
    conflictCheck(
      citationTable,
      `${versionColumn} = ${versionUuid} and source_document_id = ${sourceUuid} and locator = ${sqlText(citation.locator)} and catalog_package_id = ${packageUuid} and claim_summary = ${sqlText(citation.claimSummary)}`,
      identity,
    ),
  ].join("\n");
}

function sourceSql(source: CatalogSource, packageKey: string): string {
  const sourceId = stableCatalogUuid("source", source.id);
  const id = uuidLiteral(sourceId);
  return [
    "insert into catalog.source_documents (",
    "  id, source_key, source_kind, url, publisher, title, retrieved_on, content_sha256",
    ") values (",
    `  ${id}, ${sqlText(source.id)}, ${sqlText(source.kind)}, ${sqlText(source.url)},`,
    `  ${sqlText(source.publisher)}, ${sqlText(source.title)}, ${sqlDate(source.retrievedOn)}, ${sqlText(source.contentFingerprint)}`,
    ") on conflict do nothing;",
    conflictCheck(
      "catalog.source_documents",
      `id = ${id} and source_key = ${sqlText(source.id)} and source_kind = ${sqlText(source.kind)} and url = ${sqlText(source.url)} and publisher = ${sqlText(source.publisher)} and title = ${sqlText(source.title)} and retrieved_on = ${sqlDate(source.retrievedOn)} and content_sha256 = ${sqlText(source.contentFingerprint)}`,
      `${packageKey} source ${source.id}`,
    ),
  ].join("\n");
}

function sortedCitations(citations: readonly CatalogCitation[]): readonly CatalogCitation[] {
  return [...citations].sort((left, right) =>
    `${left.sourceId}\u0000${left.locator}`.localeCompare(`${right.sourceId}\u0000${right.locator}`));
}

export function compileCatalogPublication(catalogPackage: ValidatedCatalogPackage): string {
  assertCatalogPackagePublishable(catalogPackage);
  const { approvedOn, reviewedBy } = catalogPackage.review;
  const { nextVerificationOn, importedBy, changeSummary } = catalogPackage.publication;
  if (
    approvedOn === null
    || reviewedBy === null
    || nextVerificationOn === null
    || importedBy === null
    || changeSummary === null
  ) {
    throw new Error("Catalog package publication metadata is incomplete");
  }

  const contentSha256 = catalogPackageDigest(catalogPackage);
  const packageId = stableCatalogUuid("package", catalogPackage.packageId);
  const issuerId = stableCatalogUuid("issuer", catalogPackage.issuer.slug);
  const productKey = `${catalogPackage.issuer.slug}/${catalogPackage.product.slug}`;
  const databaseProductSlug = `${catalogPackage.issuer.slug}-${catalogPackage.product.slug}`;
  const productId = stableCatalogUuid("product", productKey);
  const productVersionKey = `${productKey}/${catalogPackage.product.versionLabel}`;
  const productVersionId = stableCatalogUuid("product-version", productVersionKey);
  const eventId = stableCatalogUuid("publication-event", `${catalogPackage.packageId}/published`);
  const packageUuid = uuidLiteral(packageId);
  const issuerUuid = uuidLiteral(issuerId);
  const productUuid = uuidLiteral(productId);
  const productVersionUuid = uuidLiteral(productVersionId);
  const approvedTimestamp = sqlTimestampForDate(approvedOn);
  const lines: string[] = [
    "begin;",
    "",
    `-- Generated deterministically from ${catalogPackage.packageId}.`,
    `-- catalog-package-sha256: ${contentSha256}`,
    `-- reviewed-by: ${reviewedBy}`,
    "",
    "insert into catalog.catalog_packages (",
    "  id, package_key, schema_version, package_kind, content_sha256, review_status, approved_on, imported_by, change_summary",
    ") values (",
    `  ${packageUuid}, ${sqlText(catalogPackage.packageId)}, ${catalogPackage.schemaVersion}, ${sqlText(catalogPackage.kind)},`,
    `  ${sqlText(contentSha256)}, ${sqlText(catalogPackage.review.status)}, ${sqlDate(approvedOn)},`,
    `  ${sqlText(importedBy)}, ${sqlText(changeSummary)}`,
    ") on conflict do nothing;",
    conflictCheck(
      "catalog.catalog_packages",
      `id = ${packageUuid} and package_key = ${sqlText(catalogPackage.packageId)} and schema_version = ${catalogPackage.schemaVersion} and package_kind = ${sqlText(catalogPackage.kind)} and content_sha256 = ${sqlText(contentSha256)} and review_status = ${sqlText(catalogPackage.review.status)} and approved_on = ${sqlDate(approvedOn)} and imported_by = ${sqlText(importedBy)} and change_summary = ${sqlText(changeSummary)}`,
      `${catalogPackage.packageId} package`,
    ),
    "",
  ];

  for (const source of [...catalogPackage.sources].sort((left, right) => left.id.localeCompare(right.id))) {
    lines.push(sourceSql(source, catalogPackage.packageId), "");
  }

  lines.push(
    "insert into catalog.issuers (id, slug, display_name) values (",
    `  ${issuerUuid}, ${sqlText(catalogPackage.issuer.slug)}, ${sqlText(catalogPackage.issuer.displayName)}`,
    ") on conflict do nothing;",
    conflictCheck(
      "catalog.issuers",
      `id = ${issuerUuid} and slug = ${sqlText(catalogPackage.issuer.slug)} and display_name = ${sqlText(catalogPackage.issuer.displayName)}`,
      `${catalogPackage.packageId} issuer`,
    ),
    "",
    "insert into catalog.card_products (id, issuer_id, slug, display_name, network) values (",
    `  ${productUuid}, ${issuerUuid}, ${sqlText(databaseProductSlug)}, ${sqlText(catalogPackage.product.displayName)}, ${sqlNullableText(catalogPackage.product.network)}`,
    ") on conflict do nothing;",
    conflictCheck(
      "catalog.card_products",
      `id = ${productUuid} and issuer_id = ${issuerUuid} and slug = ${sqlText(databaseProductSlug)} and display_name = ${sqlText(catalogPackage.product.displayName)} and network is not distinct from ${sqlNullableText(catalogPackage.product.network)}`,
      `${catalogPackage.packageId} product`,
    ),
    "",
    "insert into catalog.card_product_versions (",
    "  id, card_product_id, version_label, effective_from, effective_to, annual_fee, currency,",
    "  verification_status, verified_at, catalog_package_id, cohort_key, next_verification_on",
    ") values (",
    `  ${productVersionUuid}, ${productUuid}, ${sqlText(catalogPackage.product.versionLabel)},`,
    `  ${sqlDate(catalogPackage.product.effectiveFrom)}, ${sqlNullableDate(catalogPackage.product.effectiveTo)},`,
    `  ${sqlText(catalogPackage.product.annualFee)}::numeric, ${sqlText(catalogPackage.product.currency)},`,
    `  'verified', ${approvedTimestamp}, ${packageUuid}, 'public', ${sqlDate(nextVerificationOn)}`,
    ") on conflict do nothing;",
    conflictCheck(
      "catalog.card_product_versions",
      `id = ${productVersionUuid} and card_product_id = ${productUuid} and version_label = ${sqlText(catalogPackage.product.versionLabel)} and effective_from = ${sqlDate(catalogPackage.product.effectiveFrom)} and effective_to is not distinct from ${sqlNullableDate(catalogPackage.product.effectiveTo)} and annual_fee = ${sqlText(catalogPackage.product.annualFee)}::numeric and currency = ${sqlText(catalogPackage.product.currency)} and verification_status = 'verified' and verified_at = ${approvedTimestamp} and catalog_package_id = ${packageUuid} and cohort_key = 'public' and corrects_version_id is null and next_verification_on = ${sqlDate(nextVerificationOn)} and superseded_at is null`,
      `${catalogPackage.packageId} product version`,
    ),
    "",
  );

  const sourceIds = new Map(catalogPackage.sources.map((source) => [
    source.id,
    stableCatalogUuid("source", source.id),
  ]));
  for (const citation of sortedCitations(catalogPackage.product.citations)) {
    const sourceId = sourceIds.get(citation.sourceId);
    if (sourceId === undefined) throw new Error(`Catalog assertion references unknown source: ${citation.sourceId}`);
    lines.push(citationSql({
      citation,
      packageId,
      sourceId,
      versionId: productVersionId,
      citationTable: "catalog.card_product_version_sources",
      versionColumn: "card_product_version_id",
      identity: `${catalogPackage.packageId} product citation ${citation.sourceId}/${citation.locator}`,
    }), "");
  }

  for (const benefit of [...catalogPackage.product.benefits].sort((left, right) => left.slug.localeCompare(right.slug))) {
    const benefitKey = `${productKey}/${benefit.slug}`;
    const benefitDefinitionId = stableCatalogUuid("benefit-definition", benefitKey);
    const benefitVersionId = stableCatalogUuid(
      "benefit-version",
      `${benefitKey}/${benefit.versionLabel}`,
    );
    const benefitDefinitionUuid = uuidLiteral(benefitDefinitionId);
    const benefitVersionUuid = uuidLiteral(benefitVersionId);
    const intervalMonths = benefit.schedule.intervalMonths === null ? "null" : String(benefit.schedule.intervalMonths);

    lines.push(
      "insert into catalog.benefit_definitions (id, slug, display_name) values (",
      `  ${benefitDefinitionUuid}, ${sqlText(`${catalogPackage.issuer.slug}-${catalogPackage.product.slug}-${benefit.slug}`)}, ${sqlText(benefit.displayName)}`,
      ") on conflict do nothing;",
      conflictCheck(
        "catalog.benefit_definitions",
        `id = ${benefitDefinitionUuid} and slug = ${sqlText(`${catalogPackage.issuer.slug}-${catalogPackage.product.slug}-${benefit.slug}`)} and display_name = ${sqlText(benefit.displayName)}`,
        `${catalogPackage.packageId} benefit ${benefit.slug}`,
      ),
      "",
      "insert into catalog.benefit_versions (",
      "  id, benefit_definition_id, version_label, effective_from, effective_to, allowance, unit, currency,",
      "  schedule_kind, timezone, instructions, verification_status, verified_at, catalog_package_id,",
      "  cohort_key, next_verification_on, enrollment_required, schedule_interval_months",
      ") values (",
      `  ${benefitVersionUuid}, ${benefitDefinitionUuid}, ${sqlText(benefit.versionLabel)},`,
      `  ${sqlDate(benefit.effectiveFrom)}, ${sqlNullableDate(benefit.effectiveTo)}, ${sqlText(benefit.allowance)}::numeric,`,
      `  ${sqlText(benefit.unit)}, ${sqlNullableText(benefit.currency)}, ${sqlText(benefit.schedule.kind)},`,
      `  ${sqlText(benefit.schedule.timezone)}, ${sqlText(benefit.instructions)}, 'verified', ${approvedTimestamp},`,
      `  ${packageUuid}, 'public', ${sqlDate(nextVerificationOn)}, ${benefit.enrollmentRequired ? "true" : "false"}, ${intervalMonths}`,
      ") on conflict do nothing;",
      conflictCheck(
        "catalog.benefit_versions",
        `id = ${benefitVersionUuid} and benefit_definition_id = ${benefitDefinitionUuid} and version_label = ${sqlText(benefit.versionLabel)} and effective_from = ${sqlDate(benefit.effectiveFrom)} and effective_to is not distinct from ${sqlNullableDate(benefit.effectiveTo)} and allowance = ${sqlText(benefit.allowance)}::numeric and unit = ${sqlText(benefit.unit)} and currency is not distinct from ${sqlNullableText(benefit.currency)} and schedule_kind = ${sqlText(benefit.schedule.kind)} and timezone = ${sqlText(benefit.schedule.timezone)} and instructions = ${sqlText(benefit.instructions)} and verification_status = 'verified' and verified_at = ${approvedTimestamp} and catalog_package_id = ${packageUuid} and cohort_key = 'public' and corrects_version_id is null and next_verification_on = ${sqlDate(nextVerificationOn)} and enrollment_required = ${benefit.enrollmentRequired ? "true" : "false"} and schedule_interval_months is not distinct from ${intervalMonths} and superseded_at is null`,
        `${catalogPackage.packageId} benefit version ${benefit.slug}`,
      ),
      "",
    );

    for (const citation of sortedCitations(benefit.citations)) {
      const sourceId = sourceIds.get(citation.sourceId);
      if (sourceId === undefined) throw new Error(`Catalog assertion references unknown source: ${citation.sourceId}`);
      lines.push(citationSql({
        citation,
        packageId,
        sourceId,
        versionId: benefitVersionId,
        citationTable: "catalog.benefit_version_sources",
        versionColumn: "benefit_version_id",
        identity: `${catalogPackage.packageId} benefit citation ${benefit.slug}/${citation.sourceId}/${citation.locator}`,
      }), "");
    }

    lines.push(
      "insert into catalog.product_version_benefits (",
      "  card_product_version_id, benefit_definition_id, benefit_version_id",
      ") values (",
      `  ${productVersionUuid}, ${benefitDefinitionUuid}, ${benefitVersionUuid}`,
      ") on conflict do nothing;",
      conflictCheck(
        "catalog.product_version_benefits",
        `card_product_version_id = ${productVersionUuid} and benefit_definition_id = ${benefitDefinitionUuid} and benefit_version_id = ${benefitVersionUuid}`,
        `${catalogPackage.packageId} benefit link ${benefit.slug}`,
      ),
      "",
    );
  }

  const eventUuid = uuidLiteral(eventId);
  lines.push(
    `select catalog.assert_package_complete(${packageUuid});`,
    "",
    "insert into catalog.publication_events (",
    "  id, catalog_package_id, event_type, occurred_at, actor, details",
    ") values (",
    `  ${eventUuid}, ${packageUuid}, 'published', ${approvedTimestamp}, ${sqlText(importedBy)},`,
    `  jsonb_build_object('contentSha256', ${sqlText(contentSha256)}, 'packageId', ${sqlText(catalogPackage.packageId)}, 'reviewedBy', ${sqlText(reviewedBy)})`,
    ") on conflict do nothing;",
    conflictCheck(
      "catalog.publication_events",
      `id = ${eventUuid} and catalog_package_id = ${packageUuid} and event_type = 'published' and occurred_at = ${approvedTimestamp} and actor = ${sqlText(importedBy)} and details = jsonb_build_object('contentSha256', ${sqlText(contentSha256)}, 'packageId', ${sqlText(catalogPackage.packageId)}, 'reviewedBy', ${sqlText(reviewedBy)})`,
      `${catalogPackage.packageId} publication event`,
    ),
    "",
    "commit;",
    "",
  );

  return lines.join("\n");
}
