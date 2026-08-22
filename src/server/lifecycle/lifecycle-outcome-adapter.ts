import type { SupabaseClient } from "@supabase/supabase-js";

import { compareDecimals, normalizeDecimal, type DecimalString } from "../../domain/shared/decimal.ts";
import type { AnnualReviewChecklistKey } from "./annual-review-adapter.ts";

export type LifecycleOutcomeStatus = "active" | "downgraded" | "closed";

export interface RetentionOfferSummary {
  retentionOfferId: string;
  offeredOn: string;
  expiresOn: string | null;
  cardProductVersionId: string;
  estimatedValue: DecimalString;
  currency: string;
  offerSummary: string;
}

export interface LifecycleOutcomeSummary {
  lifecycleStatus: LifecycleOutcomeStatus;
  localToday: string;
  latestRetentionOffer: RetentionOfferSummary | null;
  retentionOfferCount: number;
  latestAnnualReviewId: string | null;
  latestAnnualReviewOn: string | null;
  unresolvedChecklist: readonly AnnualReviewChecklistKey[];
  closureReady: boolean;
  closedOn: string | null;
  lifecycleEventCount: number;
}

export interface RetentionOfferInput {
  offeredOn: string;
  expiresOn: string | null;
  estimatedValue: DecimalString;
  offerSummary: string;
}

export interface TrackerClosureInput {
  closedOn: string;
  confirmation: "CLOSE IN TRACKER";
}

export type LifecycleOutcomeErrorCode = "INVALID_INPUT" | "LIST_FAILED" | "UPDATE_FAILED";

export class LifecycleOutcomeError extends Error {
  readonly code: LifecycleOutcomeErrorCode;

  constructor(code: LifecycleOutcomeErrorCode) {
    super(code);
    this.name = "LifecycleOutcomeError";
    this.code = code;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAIN_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_CURRENCY_PATTERN = /^[A-Z]{3}$/;
const LIFECYCLE_STATUSES = new Set<LifecycleOutcomeStatus>(["active", "downgraded", "closed"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validDate(value: unknown): value is string {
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

function parseSummary(value: unknown): LifecycleOutcomeSummary {
  if (
    !isRecord(value)
    || typeof value.lifecycle_status !== "string"
    || !LIFECYCLE_STATUSES.has(value.lifecycle_status as LifecycleOutcomeStatus)
    || !validDate(value.local_today)
    || !(value.latest_retention_offer_id === null
      || (typeof value.latest_retention_offer_id === "string" && UUID_PATTERN.test(value.latest_retention_offer_id)))
    || !(value.latest_annual_review_id === null
      || (typeof value.latest_annual_review_id === "string" && UUID_PATTERN.test(value.latest_annual_review_id)))
    || !(value.latest_annual_review_on === null || validDate(value.latest_annual_review_on))
    || !(value.closed_on === null || validDate(value.closed_on))
    || typeof value.closure_ready !== "boolean"
  ) {
    throw new LifecycleOutcomeError("LIST_FAILED");
  }

  const retentionOfferCount = databaseCount(value.retention_offer_count);
  const lifecycleEventCount = databaseCount(value.lifecycle_event_count);
  if (retentionOfferCount === null || lifecycleEventCount === null) {
    throw new LifecycleOutcomeError("LIST_FAILED");
  }

  let latestRetentionOffer: RetentionOfferSummary | null = null;
  if (value.latest_retention_offer_id !== null) {
    const estimatedValue = databaseDecimal(value.latest_retention_estimated_value);
    if (
      !validDate(value.latest_retention_offered_on)
      || !(value.latest_retention_expires_on === null || validDate(value.latest_retention_expires_on))
      || (value.latest_retention_expires_on !== null && value.latest_retention_expires_on < value.latest_retention_offered_on)
      || typeof value.latest_retention_card_product_version_id !== "string"
      || !UUID_PATTERN.test(value.latest_retention_card_product_version_id)
      || estimatedValue === null
      || compareDecimals(estimatedValue, "0") < 0
      || typeof value.latest_retention_currency !== "string"
      || !ISO_CURRENCY_PATTERN.test(value.latest_retention_currency)
      || typeof value.latest_retention_offer_summary !== "string"
      || value.latest_retention_offer_summary.trim().length === 0
      || value.latest_retention_offer_summary.length > 1000
    ) {
      throw new LifecycleOutcomeError("LIST_FAILED");
    }
    latestRetentionOffer = {
      retentionOfferId: value.latest_retention_offer_id,
      offeredOn: value.latest_retention_offered_on,
      expiresOn: value.latest_retention_expires_on,
      cardProductVersionId: value.latest_retention_card_product_version_id,
      estimatedValue,
      currency: value.latest_retention_currency,
      offerSummary: value.latest_retention_offer_summary,
    };
  } else if (retentionOfferCount !== 0) {
    throw new LifecycleOutcomeError("LIST_FAILED");
  }

  const unresolvedChecklist: AnnualReviewChecklistKey[] = [];
  if (value.latest_annual_review_id !== null) {
    if (
      value.latest_annual_review_on === null
      || typeof value.points_reviewed !== "boolean"
      || typeof value.certificates_reviewed !== "boolean"
      || typeof value.benefits_reviewed !== "boolean"
      || typeof value.subscriptions_reviewed !== "boolean"
    ) {
      throw new LifecycleOutcomeError("LIST_FAILED");
    }
    if (!value.points_reviewed) unresolvedChecklist.push("points");
    if (!value.certificates_reviewed) unresolvedChecklist.push("certificates");
    if (!value.benefits_reviewed) unresolvedChecklist.push("benefits");
    if (!value.subscriptions_reviewed) unresolvedChecklist.push("subscriptions");
  } else if (
    value.latest_annual_review_on !== null
    || value.points_reviewed !== null
    || value.certificates_reviewed !== null
    || value.benefits_reviewed !== null
    || value.subscriptions_reviewed !== null
  ) {
    throw new LifecycleOutcomeError("LIST_FAILED");
  }

  const expectedClosureReady = value.lifecycle_status === "active"
    && value.latest_annual_review_id !== null
    && unresolvedChecklist.length === 0;
  if (value.closure_ready !== expectedClosureReady) throw new LifecycleOutcomeError("LIST_FAILED");

  return {
    lifecycleStatus: value.lifecycle_status as LifecycleOutcomeStatus,
    localToday: value.local_today,
    latestRetentionOffer,
    retentionOfferCount,
    latestAnnualReviewId: value.latest_annual_review_id,
    latestAnnualReviewOn: value.latest_annual_review_on,
    unresolvedChecklist,
    closureReady: value.closure_ready,
    closedOn: value.closed_on,
    lifecycleEventCount,
  };
}

function normalizeMoney(value: unknown): DecimalString {
  if (typeof value !== "string") throw new LifecycleOutcomeError("INVALID_INPUT");
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > 64 || /[eE,]/.test(candidate)) {
    throw new LifecycleOutcomeError("INVALID_INPUT");
  }
  try {
    const normalized = normalizeDecimal(candidate);
    if (compareDecimals(normalized, "0") < 0 || compareDecimals(normalized, "999999999.99") > 0) {
      throw new Error("out of range");
    }
    return normalized;
  } catch {
    throw new LifecycleOutcomeError("INVALID_INPUT");
  }
}

export function normalizeRetentionOfferInput(input: Readonly<Record<string, unknown>>): RetentionOfferInput {
  if (!validDate(input.offeredOn)) throw new LifecycleOutcomeError("INVALID_INPUT");
  let expiresOn: string | null;
  if (input.expiresOn === null || input.expiresOn === undefined || input.expiresOn === "") expiresOn = null;
  else if (validDate(input.expiresOn)) expiresOn = input.expiresOn;
  else throw new LifecycleOutcomeError("INVALID_INPUT");
  if (expiresOn !== null && expiresOn < input.offeredOn) throw new LifecycleOutcomeError("INVALID_INPUT");
  if (typeof input.offerSummary !== "string") throw new LifecycleOutcomeError("INVALID_INPUT");
  const offerSummary = input.offerSummary.trim();
  if (offerSummary.length < 1 || offerSummary.length > 1000) throw new LifecycleOutcomeError("INVALID_INPUT");
  return {
    offeredOn: input.offeredOn,
    expiresOn,
    estimatedValue: normalizeMoney(input.estimatedValue),
    offerSummary,
  };
}

export function normalizeTrackerClosureInput(input: Readonly<Record<string, unknown>>): TrackerClosureInput {
  if (!validDate(input.closedOn) || input.confirmation !== "CLOSE IN TRACKER") {
    throw new LifecycleOutcomeError("INVALID_INPUT");
  }
  return { closedOn: input.closedOn, confirmation: input.confirmation };
}

export async function getCurrentUserCardLifecycleOutcomes(
  client: SupabaseClient,
  cardId: string,
): Promise<LifecycleOutcomeSummary> {
  if (!UUID_PATTERN.test(cardId)) throw new LifecycleOutcomeError("INVALID_INPUT");
  const { data, error } = await client.schema("app").rpc("get_current_user_card_lifecycle_outcomes", {
    input_card_id: cardId,
  });
  if (error || !Array.isArray(data) || data.length !== 1) throw new LifecycleOutcomeError("LIST_FAILED");
  return parseSummary(data[0]);
}

export async function recordCurrentUserRetentionOffer(
  client: SupabaseClient,
  cardId: string,
  rawInput: Readonly<Record<string, unknown>>,
): Promise<number> {
  if (!UUID_PATTERN.test(cardId)) throw new LifecycleOutcomeError("INVALID_INPUT");
  const input = normalizeRetentionOfferInput(rawInput);
  const { data, error } = await client.schema("app").rpc("record_current_user_retention_offer", {
    input_card_id: cardId,
    input_offered_on: input.offeredOn,
    input_expires_on: input.expiresOn,
    input_estimated_value: input.estimatedValue,
    input_offer_summary: input.offerSummary,
  });
  const count = databaseCount(data);
  if (error || count === null || count > 1) throw new LifecycleOutcomeError("UPDATE_FAILED");
  return count;
}

export async function closeCurrentUserCardInTracker(
  client: SupabaseClient,
  cardId: string,
  rawInput: Readonly<Record<string, unknown>>,
): Promise<number> {
  if (!UUID_PATTERN.test(cardId)) throw new LifecycleOutcomeError("INVALID_INPUT");
  const input = normalizeTrackerClosureInput(rawInput);
  const { data, error } = await client.schema("app").rpc("close_current_user_card_in_tracker", {
    input_card_id: cardId,
    input_closed_on: input.closedOn,
    input_confirmation: input.confirmation,
  });
  const count = databaseCount(data);
  if (error || count === null || count > 1) throw new LifecycleOutcomeError("UPDATE_FAILED");
  return count;
}
