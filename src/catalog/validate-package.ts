import { compareDecimals, normalizeDecimal, type DecimalString } from "../domain/shared/decimal.ts";
import { comparePlainDates, parsePlainDate, type PlainDate } from "../domain/shared/plain-date.ts";

export type CatalogPackageKind = "production" | "synthetic_fixture";
export type CatalogSourceKind = "issuer_primary" | "issuer_legal_terms" | "network_primary" | "synthetic_fixture";
export type CatalogReviewStatus = "draft" | "approved";

export interface CatalogSource {
  id: string;
  kind: CatalogSourceKind;
  url: string;
  publisher: string;
  title: string;
  retrievedOn: PlainDate;
  contentFingerprint: string;
}

export interface CatalogBenefitPackage {
  slug: string;
  displayName: string;
  versionLabel: string;
  effectiveFrom: PlainDate;
  effectiveTo: PlainDate | null;
  allowance: DecimalString;
  unit: "currency" | "points" | "uses";
  currency: string | null;
  schedule: {
    kind:
      | "calendar_month"
      | "calendar_quarter"
      | "calendar_half_year"
      | "calendar_year"
      | "cardmember_year"
      | "statement_cycle"
      | "rolling_window"
      | "one_time";
    timezone: string;
    intervalMonths: number | null;
  };
  enrollmentRequired: boolean;
  instructions: string;
  sourceIds: string[];
}

export interface ValidatedCatalogPackage {
  schemaVersion: 1;
  packageId: string;
  kind: CatalogPackageKind;
  issuer: { slug: string; displayName: string };
  product: {
    slug: string;
    displayName: string;
    network: string | null;
    versionLabel: string;
    effectiveFrom: PlainDate;
    effectiveTo: PlainDate | null;
    annualFee: DecimalString;
    currency: string;
    sourceIds: string[];
    benefits: CatalogBenefitPackage[];
  };
  sources: CatalogSource[];
  review: { status: CatalogReviewStatus; approvedOn: PlainDate | null };
}

type JsonRecord = Record<string, unknown>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_CURRENCY = /^[A-Z]{3}$/;
const SHA256 = /^[a-f0-9]{64}$/;

function record(value: unknown, path: string, allowedKeys: readonly string[]): JsonRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${path} must be an object`);
  const result = value as JsonRecord;
  const unknown = Object.keys(result).filter((key) => !allowedKeys.includes(key));
  if (unknown.length > 0) throw new Error(`${path} contains unknown fields: ${unknown.join(", ")}`);
  return result;
}

function stringValue(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${path} must be a non-empty string`);
  return value.trim();
}

function nullableString(value: unknown, path: string): string | null {
  return value === null ? null : stringValue(value, path);
}

function plainDate(value: unknown, path: string): PlainDate {
  const date = stringValue(value, path);
  try {
    parsePlainDate(date);
  } catch {
    throw new Error(`${path} must be a valid YYYY-MM-DD date`);
  }
  return date;
}

function nullableDate(value: unknown, path: string): PlainDate | null {
  return value === null ? null : plainDate(value, path);
}

function decimal(value: unknown, path: string, positive: boolean): DecimalString {
  if (typeof value !== "string") throw new Error(`${path} must be a decimal string`);
  let normalized: DecimalString;
  try {
    normalized = normalizeDecimal(value);
  } catch {
    throw new Error(`${path} must be a decimal string`);
  }
  const comparison = compareDecimals(normalized, "0");
  if (positive ? comparison <= 0 : comparison < 0) {
    throw new Error(`${path} must be ${positive ? "positive" : "non-negative"}`);
  }
  return normalized;
}

function enumValue<T extends string>(value: unknown, path: string, allowed: readonly T[]): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new Error(`${path} must be one of: ${allowed.join(", ")}`);
  }
  return value as T;
}

function stringArray(value: unknown, path: string): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error(`${path} must contain at least one source id`);
  const values = value.map((item, index) => stringValue(item, `${path}[${index}]`));
  if (new Set(values).size !== values.length) throw new Error(`${path} contains duplicate source ids`);
  return values;
}

function assertEffectiveRange(from: PlainDate, to: PlainDate | null, path: string): void {
  if (to !== null && comparePlainDates(from, to) >= 0) throw new Error(`${path}.effectiveTo must follow effectiveFrom`);
}

function timezone(value: unknown, path: string): string {
  const result = stringValue(value, path);
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: result }).format();
  } catch {
    throw new Error(`${path} must be a valid IANA timezone`);
  }
  return result;
}

function validateSource(value: unknown, index: number): CatalogSource {
  const path = `sources[${index}]`;
  const source = record(value, path, ["id", "kind", "url", "publisher", "title", "retrievedOn", "contentFingerprint"]);
  const url = stringValue(source.url, `${path}.url`);
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error(`${path}.url must be an absolute URL`);
  }
  if (parsedUrl.protocol !== "https:") throw new Error(`${path}.url must use HTTPS`);
  const contentFingerprint = stringValue(source.contentFingerprint, `${path}.contentFingerprint`);
  if (!SHA256.test(contentFingerprint)) throw new Error(`${path}.contentFingerprint must be a lowercase SHA-256 digest`);

  return {
    id: stringValue(source.id, `${path}.id`),
    kind: enumValue(source.kind, `${path}.kind`, [
      "issuer_primary",
      "issuer_legal_terms",
      "network_primary",
      "synthetic_fixture",
    ]),
    url,
    publisher: stringValue(source.publisher, `${path}.publisher`),
    title: stringValue(source.title, `${path}.title`),
    retrievedOn: plainDate(source.retrievedOn, `${path}.retrievedOn`),
    contentFingerprint,
  };
}

function validateBenefit(value: unknown, index: number): CatalogBenefitPackage {
  const path = `product.benefits[${index}]`;
  const benefit = record(value, path, [
    "slug",
    "displayName",
    "versionLabel",
    "effectiveFrom",
    "effectiveTo",
    "allowance",
    "unit",
    "currency",
    "schedule",
    "enrollmentRequired",
    "instructions",
    "sourceIds",
  ]);
  const slug = stringValue(benefit.slug, `${path}.slug`);
  if (!SLUG.test(slug)) throw new Error(`${path}.slug must be a lowercase kebab-case slug`);
  const effectiveFrom = plainDate(benefit.effectiveFrom, `${path}.effectiveFrom`);
  const effectiveTo = nullableDate(benefit.effectiveTo, `${path}.effectiveTo`);
  assertEffectiveRange(effectiveFrom, effectiveTo, path);
  const unit = enumValue(benefit.unit, `${path}.unit`, ["currency", "points", "uses"]);
  const currency = nullableString(benefit.currency, `${path}.currency`);
  if (unit === "currency" && (currency === null || !ISO_CURRENCY.test(currency))) {
    throw new Error(`${path}.currency must be an ISO currency for a currency benefit`);
  }
  if (unit !== "currency" && currency !== null) throw new Error(`${path}.currency must be null for a non-currency benefit`);

  const scheduleValue = record(benefit.schedule, `${path}.schedule`, ["kind", "timezone", "intervalMonths"]);
  const scheduleKind = enumValue(scheduleValue.kind, `${path}.schedule.kind`, [
    "calendar_month",
    "calendar_quarter",
    "calendar_half_year",
    "calendar_year",
    "cardmember_year",
    "statement_cycle",
    "rolling_window",
    "one_time",
  ]);
  const intervalMonths = scheduleValue.intervalMonths;
  if (scheduleKind === "rolling_window") {
    if (!Number.isInteger(intervalMonths) || (intervalMonths as number) <= 0) {
      throw new Error(`${path}.schedule.intervalMonths must be positive for a rolling window`);
    }
  } else if (intervalMonths !== null) {
    throw new Error(`${path}.schedule.intervalMonths must be null outside a rolling window`);
  }
  if (typeof benefit.enrollmentRequired !== "boolean") throw new Error(`${path}.enrollmentRequired must be boolean`);

  return {
    slug,
    displayName: stringValue(benefit.displayName, `${path}.displayName`),
    versionLabel: stringValue(benefit.versionLabel, `${path}.versionLabel`),
    effectiveFrom,
    effectiveTo,
    allowance: decimal(benefit.allowance, `${path}.allowance`, true),
    unit,
    currency,
    schedule: {
      kind: scheduleKind,
      timezone: timezone(scheduleValue.timezone, `${path}.schedule.timezone`),
      intervalMonths: scheduleKind === "rolling_window" ? (intervalMonths as number) : null,
    },
    enrollmentRequired: benefit.enrollmentRequired,
    instructions: stringValue(benefit.instructions, `${path}.instructions`),
    sourceIds: stringArray(benefit.sourceIds, `${path}.sourceIds`),
  };
}

export function validateCatalogPackage(input: unknown): ValidatedCatalogPackage {
  const root = record(input, "package", ["schemaVersion", "packageId", "kind", "issuer", "product", "sources", "review"]);
  if (root.schemaVersion !== 1) throw new Error("package.schemaVersion must equal 1");
  const kind = enumValue(root.kind, "package.kind", ["production", "synthetic_fixture"]);

  const issuerValue = record(root.issuer, "issuer", ["slug", "displayName"]);
  const issuerSlug = stringValue(issuerValue.slug, "issuer.slug");
  if (!SLUG.test(issuerSlug)) throw new Error("issuer.slug must be a lowercase kebab-case slug");

  const productValue = record(root.product, "product", [
    "slug",
    "displayName",
    "network",
    "versionLabel",
    "effectiveFrom",
    "effectiveTo",
    "annualFee",
    "currency",
    "sourceIds",
    "benefits",
  ]);
  const productSlug = stringValue(productValue.slug, "product.slug");
  if (!SLUG.test(productSlug)) throw new Error("product.slug must be a lowercase kebab-case slug");
  const productEffectiveFrom = plainDate(productValue.effectiveFrom, "product.effectiveFrom");
  const productEffectiveTo = nullableDate(productValue.effectiveTo, "product.effectiveTo");
  assertEffectiveRange(productEffectiveFrom, productEffectiveTo, "product");
  const productCurrency = stringValue(productValue.currency, "product.currency");
  if (!ISO_CURRENCY.test(productCurrency)) throw new Error("product.currency must be an ISO currency");
  if (!Array.isArray(productValue.benefits) || productValue.benefits.length === 0) {
    throw new Error("product.benefits must contain at least one benefit");
  }
  const benefits = productValue.benefits.map(validateBenefit);
  if (new Set(benefits.map(({ slug }) => slug)).size !== benefits.length) throw new Error("product.benefits contains duplicate slugs");

  if (!Array.isArray(root.sources) || root.sources.length === 0) throw new Error("sources must contain at least one source");
  const sources = root.sources.map(validateSource);
  const sourceIds = new Set(sources.map(({ id }) => id));
  if (sourceIds.size !== sources.length) throw new Error("sources contains duplicate ids");

  const productSourceIds = stringArray(productValue.sourceIds, "product.sourceIds");
  for (const sourceId of [...productSourceIds, ...benefits.flatMap((benefit) => benefit.sourceIds)]) {
    if (!sourceIds.has(sourceId)) throw new Error(`Catalog assertion references unknown source: ${sourceId}`);
  }

  const reviewValue = record(root.review, "review", ["status", "approvedOn"]);
  const reviewStatus = enumValue(reviewValue.status, "review.status", ["draft", "approved"]);
  const approvedOn = nullableDate(reviewValue.approvedOn, "review.approvedOn");
  if ((reviewStatus === "approved") !== (approvedOn !== null)) {
    throw new Error("review.approvedOn is required only for approved packages");
  }

  if (kind === "production") {
    if (!sources.some(({ kind: sourceKind }) => sourceKind === "issuer_primary" || sourceKind === "issuer_legal_terms")) {
      throw new Error("Production packages require an issuer-primary source");
    }
    if (sources.some(({ kind: sourceKind }) => sourceKind === "synthetic_fixture")) {
      throw new Error("Production packages cannot cite synthetic sources");
    }
  } else if (sources.some(({ kind: sourceKind }) => sourceKind !== "synthetic_fixture")) {
    throw new Error("Synthetic fixture packages may cite only synthetic sources");
  }

  return {
    schemaVersion: 1,
    packageId: stringValue(root.packageId, "package.packageId"),
    kind,
    issuer: { slug: issuerSlug, displayName: stringValue(issuerValue.displayName, "issuer.displayName") },
    product: {
      slug: productSlug,
      displayName: stringValue(productValue.displayName, "product.displayName"),
      network: nullableString(productValue.network, "product.network"),
      versionLabel: stringValue(productValue.versionLabel, "product.versionLabel"),
      effectiveFrom: productEffectiveFrom,
      effectiveTo: productEffectiveTo,
      annualFee: decimal(productValue.annualFee, "product.annualFee", false),
      currency: productCurrency,
      sourceIds: productSourceIds,
      benefits,
    },
    sources,
    review: { status: reviewStatus, approvedOn },
  };
}

export function assertCatalogPackagePublishable(catalogPackage: ValidatedCatalogPackage): void {
  if (catalogPackage.kind !== "production") throw new Error("Synthetic fixture packages cannot be published");
  if (catalogPackage.review.status !== "approved") throw new Error("Catalog package requires explicit approval before publication");
}
