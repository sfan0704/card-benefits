import type { SupabaseClient } from "@supabase/supabase-js";

import { compareDecimals, normalizeDecimal, type DecimalString } from "../../domain/shared/decimal.ts";
import { parsePlainDate, type PlainDate } from "../../domain/shared/plain-date.ts";

export type CatalogStatus = "verified" | "stale";
export type CatalogPackageKind = "production" | "synthetic_fixture";
export type CatalogBenefitUnit = "currency" | "points" | "uses";
export type CatalogScheduleKind =
  | "calendar_month"
  | "calendar_quarter"
  | "calendar_half_year"
  | "calendar_year"
  | "cardmember_year"
  | "statement_cycle"
  | "rolling_window"
  | "one_time";
export type CatalogGenerationStatus =
  | "ready"
  | "needs_opened_on"
  | "needs_statement_cycle"
  | "needs_last_used";

export interface SupportedCatalogBenefit {
  benefitDefinitionId: string;
  benefitVersionId: string;
  name: string;
  allowance: DecimalString;
  unit: CatalogBenefitUnit;
  currency: string | null;
  scheduleKind: CatalogScheduleKind;
  timezone: string;
  instructions: string;
  enrollmentRequired: boolean;
  generationStatus: CatalogGenerationStatus;
}

export interface SupportedCatalogProduct {
  cardProductId: string;
  issuerName: string;
  productName: string;
  network: string | null;
  cardProductVersionId: string;
  annualFee: DecimalString;
  currency: string;
  catalogStatus: CatalogStatus;
  catalogVerifiedOn: PlainDate | null;
  catalogNextVerificationOn: PlainDate | null;
  packageKind: CatalogPackageKind;
  benefits: readonly SupportedCatalogBenefit[];
}

export interface CardCatalogStatus {
  cardProductId: string | null;
  assignedVersionId: string | null;
  generatedPeriodCount: number;
  setupRequiredCount: number;
}

export interface CatalogConfirmationReceipt {
  cardProductId: string;
  assignedVersionId: string;
  generatedPeriodCount: number;
  setupRequiredCount: number;
}

export type CatalogMatchErrorCode = "INVALID_INPUT" | "LIST_FAILED" | "STATUS_FAILED" | "CONFIRM_FAILED";

export class CatalogMatchError extends Error {
  readonly code: CatalogMatchErrorCode;

  constructor(code: CatalogMatchErrorCode) {
    super(code);
    this.name = "CatalogMatchError";
    this.code = code;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_CURRENCY_PATTERN = /^[A-Z]{3}$/;
const UNITS = new Set<CatalogBenefitUnit>(["currency", "points", "uses"]);
const SCHEDULES = new Set<CatalogScheduleKind>([
  "calendar_month",
  "calendar_quarter",
  "calendar_half_year",
  "calendar_year",
  "cardmember_year",
  "statement_cycle",
  "rolling_window",
  "one_time",
]);
const GENERATION_STATUSES = new Set<CatalogGenerationStatus>([
  "ready",
  "needs_opened_on",
  "needs_statement_cycle",
  "needs_last_used",
]);
const CATALOG_STATUSES = new Set<CatalogStatus>(["verified", "stale"]);
const PACKAGE_KINDS = new Set<CatalogPackageKind>(["production", "synthetic_fixture"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validDate(value: unknown): value is PlainDate {
  if (typeof value !== "string") return false;
  try {
    parsePlainDate(value);
    return true;
  } catch {
    return false;
  }
}

function databaseDecimal(value: unknown): DecimalString | null {
  if (typeof value === "number" && !Number.isFinite(value)) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  try {
    return normalizeDecimal(String(value));
  } catch {
    return null;
  }
}

function databaseCount(value: unknown): number | null {
  const parsed = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof parsed === "number" && Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function validTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

function parseBenefit(value: unknown): SupportedCatalogBenefit {
  if (
    !isRecord(value)
    || typeof value.benefitDefinitionId !== "string"
    || !UUID_PATTERN.test(value.benefitDefinitionId)
    || typeof value.benefitVersionId !== "string"
    || !UUID_PATTERN.test(value.benefitVersionId)
    || typeof value.name !== "string"
    || value.name.trim().length === 0
    || typeof value.unit !== "string"
    || !UNITS.has(value.unit as CatalogBenefitUnit)
    || !(value.currency === null || typeof value.currency === "string")
    || typeof value.scheduleKind !== "string"
    || !SCHEDULES.has(value.scheduleKind as CatalogScheduleKind)
    || typeof value.timezone !== "string"
    || !validTimezone(value.timezone)
    || typeof value.instructions !== "string"
    || value.instructions.trim().length === 0
    || typeof value.enrollmentRequired !== "boolean"
    || typeof value.generationStatus !== "string"
    || !GENERATION_STATUSES.has(value.generationStatus as CatalogGenerationStatus)
  ) {
    throw new CatalogMatchError("LIST_FAILED");
  }

  const allowance = databaseDecimal(value.allowance);
  const unit = value.unit as CatalogBenefitUnit;
  if (
    allowance === null
    || compareDecimals(allowance, "0") <= 0
    || (unit === "currency" && (value.currency === null || !ISO_CURRENCY_PATTERN.test(value.currency as string)))
    || (unit !== "currency" && value.currency !== null)
  ) {
    throw new CatalogMatchError("LIST_FAILED");
  }

  return {
    benefitDefinitionId: value.benefitDefinitionId,
    benefitVersionId: value.benefitVersionId,
    name: value.name,
    allowance,
    unit,
    currency: value.currency,
    scheduleKind: value.scheduleKind as CatalogScheduleKind,
    timezone: value.timezone,
    instructions: value.instructions,
    enrollmentRequired: value.enrollmentRequired,
    generationStatus: value.generationStatus as CatalogGenerationStatus,
  };
}

function parseProduct(value: unknown): SupportedCatalogProduct {
  if (
    !isRecord(value)
    || typeof value.card_product_id !== "string"
    || !UUID_PATTERN.test(value.card_product_id)
    || typeof value.issuer_name !== "string"
    || value.issuer_name.trim().length === 0
    || typeof value.product_name !== "string"
    || value.product_name.trim().length === 0
    || !(value.network === null || typeof value.network === "string")
    || typeof value.card_product_version_id !== "string"
    || !UUID_PATTERN.test(value.card_product_version_id)
    || typeof value.currency !== "string"
    || !ISO_CURRENCY_PATTERN.test(value.currency)
    || typeof value.catalog_status !== "string"
    || !CATALOG_STATUSES.has(value.catalog_status as CatalogStatus)
    || !(value.catalog_verified_on === null || validDate(value.catalog_verified_on))
    || !(value.catalog_next_verification_on === null || validDate(value.catalog_next_verification_on))
    || typeof value.package_kind !== "string"
    || !PACKAGE_KINDS.has(value.package_kind as CatalogPackageKind)
    || !Array.isArray(value.benefits)
  ) {
    throw new CatalogMatchError("LIST_FAILED");
  }

  const annualFee = databaseDecimal(value.annual_fee);
  if (annualFee === null || compareDecimals(annualFee, "0") < 0) {
    throw new CatalogMatchError("LIST_FAILED");
  }

  return {
    cardProductId: value.card_product_id,
    issuerName: value.issuer_name,
    productName: value.product_name,
    network: value.network,
    cardProductVersionId: value.card_product_version_id,
    annualFee,
    currency: value.currency,
    catalogStatus: value.catalog_status as CatalogStatus,
    catalogVerifiedOn: value.catalog_verified_on,
    catalogNextVerificationOn: value.catalog_next_verification_on,
    packageKind: value.package_kind as CatalogPackageKind,
    benefits: value.benefits.map(parseBenefit),
  };
}

function parseStatus(value: unknown, code: "STATUS_FAILED" | "CONFIRM_FAILED"): CardCatalogStatus {
  if (
    !isRecord(value)
    || !(value.card_product_id === null || (typeof value.card_product_id === "string" && UUID_PATTERN.test(value.card_product_id)))
    || !(value.assigned_version_id === null || (typeof value.assigned_version_id === "string" && UUID_PATTERN.test(value.assigned_version_id)))
  ) {
    throw new CatalogMatchError(code);
  }
  const generatedPeriodCount = databaseCount(value.generated_period_count);
  const setupRequiredCount = databaseCount(value.setup_required_count);
  if (
    generatedPeriodCount === null
    || setupRequiredCount === null
    || ((value.card_product_id === null) !== (value.assigned_version_id === null))
    || (value.card_product_id === null && (generatedPeriodCount !== 0 || setupRequiredCount !== 0))
  ) {
    throw new CatalogMatchError(code);
  }
  return {
    cardProductId: value.card_product_id,
    assignedVersionId: value.assigned_version_id,
    generatedPeriodCount,
    setupRequiredCount,
  };
}

export async function listSupportedCatalogProducts(
  client: SupabaseClient,
): Promise<readonly SupportedCatalogProduct[]> {
  const { data, error } = await client.schema("app").rpc("list_supported_card_products");
  if (error || !Array.isArray(data)) throw new CatalogMatchError("LIST_FAILED");
  try {
    return data.map(parseProduct);
  } catch {
    throw new CatalogMatchError("LIST_FAILED");
  }
}

export async function getCurrentUserCardCatalogStatus(
  client: SupabaseClient,
  cardId: string,
): Promise<CardCatalogStatus | null> {
  if (!UUID_PATTERN.test(cardId)) return null;
  const { data, error } = await client.schema("app").rpc("get_current_user_card_catalog_status", {
    input_card_id: cardId,
  });
  if (error || !Array.isArray(data)) throw new CatalogMatchError("STATUS_FAILED");
  if (data.length === 0) return null;
  if (data.length !== 1) throw new CatalogMatchError("STATUS_FAILED");
  return parseStatus(data[0], "STATUS_FAILED");
}

export async function confirmCurrentUserCardProduct(
  client: SupabaseClient,
  cardId: unknown,
  cardProductId: unknown,
): Promise<CatalogConfirmationReceipt> {
  if (
    typeof cardId !== "string"
    || !UUID_PATTERN.test(cardId)
    || typeof cardProductId !== "string"
    || !UUID_PATTERN.test(cardProductId)
  ) {
    throw new CatalogMatchError("INVALID_INPUT");
  }

  const { data, error } = await client.schema("app").rpc("confirm_current_user_card_product", {
    input_card_id: cardId,
    input_card_product_id: cardProductId,
  });
  if (error || !Array.isArray(data) || data.length !== 1) {
    throw new CatalogMatchError("CONFIRM_FAILED");
  }
  const status = parseStatus({
    card_product_id: (data[0] as Record<string, unknown>).confirmed_card_product_id,
    assigned_version_id: (data[0] as Record<string, unknown>).assigned_version_id,
    generated_period_count: (data[0] as Record<string, unknown>).generated_period_count,
    setup_required_count: (data[0] as Record<string, unknown>).setup_required_count,
  }, "CONFIRM_FAILED");
  if (status.cardProductId === null || status.assignedVersionId === null) {
    throw new CatalogMatchError("CONFIRM_FAILED");
  }
  return {
    cardProductId: status.cardProductId,
    assignedVersionId: status.assignedVersionId,
    generatedPeriodCount: status.generatedPeriodCount,
    setupRequiredCount: status.setupRequiredCount,
  };
}
