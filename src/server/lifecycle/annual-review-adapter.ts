import type { SupabaseClient } from "@supabase/supabase-js";

import {
  compareDecimals,
  normalizeDecimal,
  subtractDecimals,
  type DecimalString,
} from "../../domain/shared/decimal.ts";

export type AnnualReviewCatalogStatus = "verified" | "stale";
export type AnnualReviewChecklistKey = "points" | "certificates" | "benefits" | "subscriptions";

export interface AnnualReviewCatalogEvidence {
  cardProductVersionId: string;
  annualFee: DecimalString;
  currency: string;
  recurringFaceValue: DecimalString;
  knownRecurringItemCount: number;
  unknownRecurringItemCount: number;
  oneTimeItemCount: number;
  status: AnnualReviewCatalogStatus;
}

export interface AnnualReviewSnapshot extends AnnualReviewCatalogEvidence {
  reviewId: string;
  reviewOn: string;
  expectedRecurringValue: DecimalString;
  realizedRecurringValue: DecimalString;
  firstYearOnlyValue: DecimalString;
  oneTimeCurrentYearValue: DecimalString;
  netExpectedRecurringValue: DecimalString;
  netRealizedRecurringValue: DecimalString;
  pointsReviewed: boolean;
  certificatesReviewed: boolean;
  benefitsReviewed: boolean;
  subscriptionsReviewed: boolean;
  unresolvedChecklist: readonly AnnualReviewChecklistKey[];
  note: string | null;
}

export interface AnnualReviewSummary {
  ready: boolean;
  localToday: string;
  currentCatalog: AnnualReviewCatalogEvidence | null;
  latestReview: AnnualReviewSnapshot | null;
  reviewCount: number;
}

export interface AnnualReviewInput {
  reviewOn: string;
  expectedRecurringValue: DecimalString;
  realizedRecurringValue: DecimalString;
  firstYearOnlyValue: DecimalString;
  oneTimeCurrentYearValue: DecimalString;
  pointsReviewed: boolean;
  certificatesReviewed: boolean;
  benefitsReviewed: boolean;
  subscriptionsReviewed: boolean;
  note: string | null;
}

export type AnnualReviewErrorCode = "INVALID_INPUT" | "LIST_FAILED" | "UPDATE_FAILED";

export class AnnualReviewError extends Error {
  readonly code: AnnualReviewErrorCode;

  constructor(code: AnnualReviewErrorCode) {
    super(code);
    this.name = "AnnualReviewError";
    this.code = code;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAIN_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_CURRENCY_PATTERN = /^[A-Z]{3}$/;
const CATALOG_STATUSES = new Set<AnnualReviewCatalogStatus>(["verified", "stale"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidPlainDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = PLAIN_DATE_PATTERN.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1])
    && date.getUTCMonth() === Number(match[2]) - 1
    && date.getUTCDate() === Number(match[3]);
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

function catalogEvidence(
  row: Record<string, unknown>,
  prefix: "current_" | "latest_",
): AnnualReviewCatalogEvidence | null {
  const productVersionId = row[`${prefix}card_product_version_id`];
  if (productVersionId === null) {
    const countValues = [
      row[`${prefix}catalog_known_recurring_item_count`],
      row[`${prefix}catalog_unknown_recurring_item_count`],
      row[`${prefix}catalog_one_time_item_count`],
    ];
    const expectedEmptyCount = prefix === "current_" ? 0 : null;
    if (
      row[`${prefix}annual_fee`] !== null
      || row[`${prefix}currency`] !== null
      || row[`${prefix}catalog_recurring_face_value`] !== null
      || row[`${prefix}catalog_status`] !== null
      || countValues.some((count) => count !== expectedEmptyCount)
    ) {
      throw new AnnualReviewError("LIST_FAILED");
    }
    return null;
  }
  const annualFee = databaseDecimal(row[`${prefix}annual_fee`]);
  const recurringFaceValue = databaseDecimal(row[`${prefix}catalog_recurring_face_value`]);
  const knownRecurringItemCount = databaseCount(row[`${prefix}catalog_known_recurring_item_count`]);
  const unknownRecurringItemCount = databaseCount(row[`${prefix}catalog_unknown_recurring_item_count`]);
  const oneTimeItemCount = databaseCount(row[`${prefix}catalog_one_time_item_count`]);
  const currency = row[`${prefix}currency`];
  const status = row[`${prefix}catalog_status`];
  if (
    typeof productVersionId !== "string"
    || !UUID_PATTERN.test(productVersionId)
    || annualFee === null
    || compareDecimals(annualFee, "0") < 0
    || recurringFaceValue === null
    || compareDecimals(recurringFaceValue, "0") < 0
    || knownRecurringItemCount === null
    || unknownRecurringItemCount === null
    || oneTimeItemCount === null
    || typeof currency !== "string"
    || !ISO_CURRENCY_PATTERN.test(currency)
    || typeof status !== "string"
    || !CATALOG_STATUSES.has(status as AnnualReviewCatalogStatus)
  ) {
    throw new AnnualReviewError("LIST_FAILED");
  }
  return {
    cardProductVersionId: productVersionId,
    annualFee,
    currency,
    recurringFaceValue,
    knownRecurringItemCount,
    unknownRecurringItemCount,
    oneTimeItemCount,
    status: status as AnnualReviewCatalogStatus,
  };
}

function parseSummary(value: unknown): AnnualReviewSummary {
  if (
    !isRecord(value)
    || typeof value.ready !== "boolean"
    || !isValidPlainDate(value.local_today)
    || !(value.latest_review_id === null || (typeof value.latest_review_id === "string" && UUID_PATTERN.test(value.latest_review_id)))
  ) {
    throw new AnnualReviewError("LIST_FAILED");
  }

  const currentCatalog = catalogEvidence(value, "current_");
  if (value.ready !== (currentCatalog !== null)) throw new AnnualReviewError("LIST_FAILED");
  const reviewCount = databaseCount(value.review_count);
  if (reviewCount === null) throw new AnnualReviewError("LIST_FAILED");

  let latestReview: AnnualReviewSnapshot | null = null;
  if (value.latest_review_id !== null) {
    const latestCatalog = catalogEvidence(value, "latest_");
    const expected = databaseDecimal(value.expected_recurring_value);
    const realized = databaseDecimal(value.realized_recurring_value);
    const firstYearOnly = databaseDecimal(value.first_year_only_value);
    const oneTime = databaseDecimal(value.one_time_current_year_value);
    if (
      latestCatalog === null
      || !isValidPlainDate(value.latest_review_on)
      || expected === null
      || realized === null
      || firstYearOnly === null
      || oneTime === null
      || [expected, realized, firstYearOnly, oneTime].some((amount) => compareDecimals(amount, "0") < 0)
      || typeof value.points_reviewed !== "boolean"
      || typeof value.certificates_reviewed !== "boolean"
      || typeof value.benefits_reviewed !== "boolean"
      || typeof value.subscriptions_reviewed !== "boolean"
      || !(value.note === null || typeof value.note === "string")
    ) {
      throw new AnnualReviewError("LIST_FAILED");
    }
    const unresolvedChecklist: AnnualReviewChecklistKey[] = [];
    if (!value.points_reviewed) unresolvedChecklist.push("points");
    if (!value.certificates_reviewed) unresolvedChecklist.push("certificates");
    if (!value.benefits_reviewed) unresolvedChecklist.push("benefits");
    if (!value.subscriptions_reviewed) unresolvedChecklist.push("subscriptions");
    latestReview = {
      ...latestCatalog,
      reviewId: value.latest_review_id,
      reviewOn: value.latest_review_on,
      expectedRecurringValue: expected,
      realizedRecurringValue: realized,
      firstYearOnlyValue: firstYearOnly,
      oneTimeCurrentYearValue: oneTime,
      netExpectedRecurringValue: subtractDecimals(expected, latestCatalog.annualFee),
      netRealizedRecurringValue: subtractDecimals(realized, latestCatalog.annualFee),
      pointsReviewed: value.points_reviewed,
      certificatesReviewed: value.certificates_reviewed,
      benefitsReviewed: value.benefits_reviewed,
      subscriptionsReviewed: value.subscriptions_reviewed,
      unresolvedChecklist,
      note: value.note,
    };
  } else if (reviewCount !== 0) {
    throw new AnnualReviewError("LIST_FAILED");
  }

  return { ready: value.ready, localToday: value.local_today, currentCatalog, latestReview, reviewCount };
}

function normalizeMoney(value: unknown): DecimalString {
  if (typeof value !== "string") throw new AnnualReviewError("INVALID_INPUT");
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > 64 || /[eE,]/.test(candidate)) {
    throw new AnnualReviewError("INVALID_INPUT");
  }
  try {
    const normalized = normalizeDecimal(candidate);
    if (compareDecimals(normalized, "0") < 0 || compareDecimals(normalized, "999999999.99") > 0) {
      throw new Error("out of range");
    }
    return normalized;
  } catch {
    throw new AnnualReviewError("INVALID_INPUT");
  }
}

function normalizeReviewed(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (value === "reviewed") return true;
  throw new AnnualReviewError("INVALID_INPUT");
}

export function normalizeAnnualReviewInput(input: Readonly<Record<string, unknown>>): AnnualReviewInput {
  if (!isValidPlainDate(input.reviewOn)) throw new AnnualReviewError("INVALID_INPUT");
  if (!(input.note === null || input.note === undefined || typeof input.note === "string")) {
    throw new AnnualReviewError("INVALID_INPUT");
  }
  const note = typeof input.note === "string" && input.note.trim().length > 0 ? input.note.trim() : null;
  if (note !== null && note.length > 2000) throw new AnnualReviewError("INVALID_INPUT");
  return {
    reviewOn: input.reviewOn,
    expectedRecurringValue: normalizeMoney(input.expectedRecurringValue),
    realizedRecurringValue: normalizeMoney(input.realizedRecurringValue),
    firstYearOnlyValue: normalizeMoney(input.firstYearOnlyValue),
    oneTimeCurrentYearValue: normalizeMoney(input.oneTimeCurrentYearValue),
    pointsReviewed: normalizeReviewed(input.pointsReviewed),
    certificatesReviewed: normalizeReviewed(input.certificatesReviewed),
    benefitsReviewed: normalizeReviewed(input.benefitsReviewed),
    subscriptionsReviewed: normalizeReviewed(input.subscriptionsReviewed),
    note,
  };
}

export async function getCurrentUserCardAnnualReview(
  client: SupabaseClient,
  cardId: string,
): Promise<AnnualReviewSummary> {
  if (!UUID_PATTERN.test(cardId)) throw new AnnualReviewError("INVALID_INPUT");
  const { data, error } = await client.schema("app").rpc("get_current_user_card_annual_review", {
    input_card_id: cardId,
  });
  if (error || !Array.isArray(data) || data.length !== 1) throw new AnnualReviewError("LIST_FAILED");
  return parseSummary(data[0]);
}

export async function recordCurrentUserAnnualReview(
  client: SupabaseClient,
  cardId: string,
  rawInput: Readonly<Record<string, unknown>>,
): Promise<number> {
  if (!UUID_PATTERN.test(cardId)) throw new AnnualReviewError("INVALID_INPUT");
  const input = normalizeAnnualReviewInput(rawInput);
  const { data, error } = await client.schema("app").rpc("record_current_user_annual_review", {
    input_card_id: cardId,
    input_review_on: input.reviewOn,
    input_expected_recurring_value: input.expectedRecurringValue,
    input_realized_recurring_value: input.realizedRecurringValue,
    input_first_year_only_value: input.firstYearOnlyValue,
    input_one_time_current_year_value: input.oneTimeCurrentYearValue,
    input_points_reviewed: input.pointsReviewed,
    input_certificates_reviewed: input.certificatesReviewed,
    input_benefits_reviewed: input.benefitsReviewed,
    input_subscriptions_reviewed: input.subscriptionsReviewed,
    input_note: input.note,
  });
  const count = databaseCount(data);
  if (error || count === null || count > 1) throw new AnnualReviewError("UPDATE_FAILED");
  return count;
}
