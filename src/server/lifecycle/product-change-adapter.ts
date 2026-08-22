import type { SupabaseClient } from "@supabase/supabase-js";

import { compareDecimals, normalizeDecimal, type DecimalString } from "../../domain/shared/decimal.ts";

export type ProductChangeLifecycleStatus = "active" | "downgraded" | "closed";

export interface DowngradeTarget {
  cardProductId: string;
  cardProductVersionId: string;
  issuerName: string;
  productName: string;
  network: string | null;
  annualFee: DecimalString;
  currency: string;
  catalogStatus: "verified" | "stale";
}

export interface ProductChangeRecord {
  productChangeEventId: string;
  changedOn: string;
  fromCardProductVersionId: string;
  toCardProductVersionId: string;
  successorUserCardId: string;
  successorIssuerName: string;
  successorProductName: string;
  successorNetwork: string | null;
}

export interface ProductChangeSummary {
  lifecycleStatus: ProductChangeLifecycleStatus;
  localToday: string;
  safetyReady: boolean;
  latestAnnualReviewId: string | null;
  latestAnnualReviewOn: string | null;
  change: ProductChangeRecord | null;
}

export interface TrackerDowngradeInput {
  targetCardProductId: string;
  changedOn: string;
  confirmation: "DOWNGRADE IN TRACKER";
}

export type ProductChangeErrorCode = "INVALID_INPUT" | "LIST_FAILED" | "UPDATE_FAILED";

export class ProductChangeError extends Error {
  readonly code: ProductChangeErrorCode;

  constructor(code: ProductChangeErrorCode) {
    super(code);
    this.name = "ProductChangeError";
    this.code = code;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAIN_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_CURRENCY_PATTERN = /^[A-Z]{3}$/;
const LIFECYCLE_STATUSES = new Set<ProductChangeLifecycleStatus>(["active", "downgraded", "closed"]);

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

function parseTarget(value: unknown): DowngradeTarget {
  if (
    !isRecord(value)
    || typeof value.card_product_id !== "string"
    || !UUID_PATTERN.test(value.card_product_id)
    || typeof value.card_product_version_id !== "string"
    || !UUID_PATTERN.test(value.card_product_version_id)
    || typeof value.issuer_name !== "string"
    || value.issuer_name.trim().length === 0
    || typeof value.product_name !== "string"
    || value.product_name.trim().length === 0
    || !(value.network === null || typeof value.network === "string")
    || typeof value.currency !== "string"
    || !ISO_CURRENCY_PATTERN.test(value.currency)
    || (value.catalog_status !== "verified" && value.catalog_status !== "stale")
  ) {
    throw new ProductChangeError("LIST_FAILED");
  }
  const annualFee = databaseDecimal(value.annual_fee);
  if (annualFee === null || compareDecimals(annualFee, "0") < 0) {
    throw new ProductChangeError("LIST_FAILED");
  }
  return {
    cardProductId: value.card_product_id,
    cardProductVersionId: value.card_product_version_id,
    issuerName: value.issuer_name,
    productName: value.product_name,
    network: value.network,
    annualFee,
    currency: value.currency,
    catalogStatus: value.catalog_status,
  };
}

function parseSummary(value: unknown): ProductChangeSummary {
  if (
    !isRecord(value)
    || typeof value.lifecycle_status !== "string"
    || !LIFECYCLE_STATUSES.has(value.lifecycle_status as ProductChangeLifecycleStatus)
    || !validDate(value.local_today)
    || typeof value.safety_ready !== "boolean"
    || !(value.latest_annual_review_id === null
      || (typeof value.latest_annual_review_id === "string" && UUID_PATTERN.test(value.latest_annual_review_id)))
    || !(value.latest_annual_review_on === null || validDate(value.latest_annual_review_on))
  ) {
    throw new ProductChangeError("LIST_FAILED");
  }
  if ((value.latest_annual_review_id === null) !== (value.latest_annual_review_on === null)) {
    throw new ProductChangeError("LIST_FAILED");
  }
  if (value.safety_ready && (value.lifecycle_status !== "active" || value.latest_annual_review_id === null)) {
    throw new ProductChangeError("LIST_FAILED");
  }

  const changeFields = [
    value.product_change_event_id,
    value.changed_on,
    value.from_card_product_version_id,
    value.to_card_product_version_id,
    value.successor_user_card_id,
    value.successor_issuer_name,
    value.successor_product_name,
    value.successor_network,
  ];
  const hasChange = value.product_change_event_id !== null;
  let change: ProductChangeRecord | null = null;
  if (hasChange) {
    if (
      typeof value.product_change_event_id !== "string"
      || !UUID_PATTERN.test(value.product_change_event_id)
      || !validDate(value.changed_on)
      || typeof value.from_card_product_version_id !== "string"
      || !UUID_PATTERN.test(value.from_card_product_version_id)
      || typeof value.to_card_product_version_id !== "string"
      || !UUID_PATTERN.test(value.to_card_product_version_id)
      || typeof value.successor_user_card_id !== "string"
      || !UUID_PATTERN.test(value.successor_user_card_id)
      || typeof value.successor_issuer_name !== "string"
      || value.successor_issuer_name.trim().length === 0
      || typeof value.successor_product_name !== "string"
      || value.successor_product_name.trim().length === 0
      || !(value.successor_network === null || typeof value.successor_network === "string")
      || value.lifecycle_status !== "downgraded"
    ) {
      throw new ProductChangeError("LIST_FAILED");
    }
    change = {
      productChangeEventId: value.product_change_event_id,
      changedOn: value.changed_on,
      fromCardProductVersionId: value.from_card_product_version_id,
      toCardProductVersionId: value.to_card_product_version_id,
      successorUserCardId: value.successor_user_card_id,
      successorIssuerName: value.successor_issuer_name,
      successorProductName: value.successor_product_name,
      successorNetwork: value.successor_network,
    };
  } else if (changeFields.some((field) => field !== null)) {
    throw new ProductChangeError("LIST_FAILED");
  }

  return {
    lifecycleStatus: value.lifecycle_status as ProductChangeLifecycleStatus,
    localToday: value.local_today,
    safetyReady: value.safety_ready,
    latestAnnualReviewId: value.latest_annual_review_id,
    latestAnnualReviewOn: value.latest_annual_review_on,
    change,
  };
}

export function normalizeTrackerDowngradeInput(input: Readonly<Record<string, unknown>>): TrackerDowngradeInput {
  if (
    typeof input.targetCardProductId !== "string"
    || !UUID_PATTERN.test(input.targetCardProductId)
    || !validDate(input.changedOn)
    || input.confirmation !== "DOWNGRADE IN TRACKER"
  ) {
    throw new ProductChangeError("INVALID_INPUT");
  }
  return {
    targetCardProductId: input.targetCardProductId,
    changedOn: input.changedOn,
    confirmation: input.confirmation,
  };
}

export async function getCurrentUserCardProductChange(
  client: SupabaseClient,
  cardId: string,
): Promise<ProductChangeSummary> {
  if (!UUID_PATTERN.test(cardId)) throw new ProductChangeError("INVALID_INPUT");
  const { data, error } = await client.schema("app").rpc("get_current_user_card_product_change", {
    input_card_id: cardId,
  });
  if (error || !Array.isArray(data) || data.length !== 1) throw new ProductChangeError("LIST_FAILED");
  return parseSummary(data[0]);
}

export async function listCurrentUserDowngradeTargets(
  client: SupabaseClient,
  cardId: string,
): Promise<readonly DowngradeTarget[]> {
  if (!UUID_PATTERN.test(cardId)) throw new ProductChangeError("INVALID_INPUT");
  const { data, error } = await client.schema("app").rpc("list_current_user_downgrade_targets", {
    input_card_id: cardId,
  });
  if (error || !Array.isArray(data)) throw new ProductChangeError("LIST_FAILED");
  return data.map(parseTarget);
}

export async function downgradeCurrentUserCardInTracker(
  client: SupabaseClient,
  cardId: string,
  rawInput: Readonly<Record<string, unknown>>,
): Promise<string> {
  if (!UUID_PATTERN.test(cardId)) throw new ProductChangeError("INVALID_INPUT");
  const input = normalizeTrackerDowngradeInput(rawInput);
  const { data, error } = await client.schema("app").rpc("downgrade_current_user_card_in_tracker", {
    input_card_id: cardId,
    input_target_card_product_id: input.targetCardProductId,
    input_changed_on: input.changedOn,
    input_confirmation: input.confirmation,
  });
  if (error || typeof data !== "string" || !UUID_PATTERN.test(data)) {
    throw new ProductChangeError("UPDATE_FAILED");
  }
  return data;
}
