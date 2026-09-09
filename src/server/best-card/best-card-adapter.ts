import type { SupabaseClient } from "@supabase/supabase-js";

import { rankBestCardRules, type BestCardRanking, type BestCardRule } from "../../domain/best-card/rank.ts";
import { compareDecimals, normalizeDecimal, type DecimalString } from "../../domain/shared/decimal.ts";
import { parsePlainDate } from "../../domain/shared/plain-date.ts";

export const BEST_CARD_CATEGORIES = [
  {
    id: "eligible_flights",
    label: "Eligible flights",
    description: "Scheduled passenger-airline tickets booked directly with an airline or through American Express Travel.",
    requiresCapStatus: true,
  },
  {
    id: "prepaid_amex_travel_hotels",
    label: "Prepaid Amex Travel hotels",
    description: "Eligible prepaid hotel reservations booked through American Express Travel.",
    requiresCapStatus: false,
  },
] as const;

export type BestCardCategory = typeof BEST_CARD_CATEGORIES[number]["id"];
export type BestCardCapInput = "available" | "reached" | "unknown";

export interface BestCardQuery {
  category: BestCardCategory;
  valuePerRewardUnit: DecimalString | null;
  capStatus: BestCardCapInput;
}

export type HostedBestCardRanking = BestCardRanking;

export type BestCardAdapterErrorCode = "INVALID_INPUT" | "LIST_FAILED";

export class BestCardAdapterError extends Error {
  readonly code: BestCardAdapterErrorCode;

  constructor(code: BestCardAdapterErrorCode) {
    super(code);
    this.name = "BestCardAdapterError";
    this.code = code;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HTTPS_URL = /^https:\/\//;
const ELIGIBILITY = new Set(["eligible", "ineligible", "unknown"]);
const CAP_STATUS = new Set(["not_applicable", "available", "reached", "unknown"]);
const CATALOG_STATUS = new Set(["verified", "stale", "disputed"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function decimal(value: unknown): DecimalString | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  try {
    return normalizeDecimal(String(value));
  } catch {
    return null;
  }
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    parsePlainDate(value);
    return true;
  } catch {
    return false;
  }
}

function parseRule(value: unknown): BestCardRule {
  if (
    !isRecord(value)
    || typeof value.rule_id !== "string"
    || !value.rule_id.trim()
    || typeof value.user_card_id !== "string"
    || !UUID_PATTERN.test(value.user_card_id)
    || typeof value.card_name !== "string"
    || !value.card_name.trim()
    || typeof value.rule_label !== "string"
    || !value.rule_label.trim()
    || typeof value.reward_currency !== "string"
    || !value.reward_currency.trim()
    || typeof value.eligibility !== "string"
    || !ELIGIBILITY.has(value.eligibility)
    || typeof value.cap_status !== "string"
    || !CAP_STATUS.has(value.cap_status)
    || typeof value.catalog_status !== "string"
    || !CATALOG_STATUS.has(value.catalog_status)
    || typeof value.restriction_note !== "string"
    || !value.restriction_note.trim()
    || !(value.source_verified_on === null || validDate(value.source_verified_on))
    || !(value.source_title === null || (typeof value.source_title === "string" && value.source_title.trim()))
    || !(value.source_url === null || (typeof value.source_url === "string" && HTTPS_URL.test(value.source_url)))
  ) {
    throw new BestCardAdapterError("LIST_FAILED");
  }

  const multiplier = decimal(value.multiplier);
  const valuePerRewardUnit = value.value_per_reward_unit === null ? null : decimal(value.value_per_reward_unit);
  if (
    multiplier === null
    || compareDecimals(multiplier, "0") < 0
    || (valuePerRewardUnit !== null && compareDecimals(valuePerRewardUnit, "0") < 0)
    || (value.catalog_status === "verified" && value.source_verified_on === null)
    || ((value.source_title === null) !== (value.source_url === null))
  ) {
    throw new BestCardAdapterError("LIST_FAILED");
  }

  return {
    id: value.rule_id,
    userCardId: value.user_card_id,
    cardName: value.card_name,
    ruleLabel: value.rule_label,
    multiplier,
    rewardCurrency: value.reward_currency,
    valuePerRewardUnit,
    eligibility: value.eligibility as BestCardRule["eligibility"],
    capStatus: value.cap_status as BestCardRule["capStatus"],
    catalogStatus: value.catalog_status as BestCardRule["catalogStatus"],
    restrictionNote: value.restriction_note,
    sourceVerifiedOn: value.source_verified_on ?? "1970-01-01",
    sourceTitle: value.source_title ?? undefined,
    sourceUrl: value.source_url ?? undefined,
  };
}

export function normalizeBestCardQuery(input: {
  category: unknown;
  valuePerRewardUnit: unknown;
  capStatus: unknown;
}): BestCardQuery {
  if (typeof input.category !== "string" || !BEST_CARD_CATEGORIES.some(({ id }) => id === input.category)) {
    throw new BestCardAdapterError("INVALID_INPUT");
  }
  const capStatus = input.capStatus === undefined || input.capStatus === null || input.capStatus === ""
    ? "unknown"
    : input.capStatus;
  if (capStatus !== "available" && capStatus !== "reached" && capStatus !== "unknown") {
    throw new BestCardAdapterError("INVALID_INPUT");
  }

  let valuePerRewardUnit: DecimalString | null = null;
  if (input.valuePerRewardUnit !== undefined && input.valuePerRewardUnit !== null && input.valuePerRewardUnit !== "") {
    if (typeof input.valuePerRewardUnit !== "string") throw new BestCardAdapterError("INVALID_INPUT");
    try {
      valuePerRewardUnit = normalizeDecimal(input.valuePerRewardUnit);
    } catch {
      throw new BestCardAdapterError("INVALID_INPUT");
    }
    if (compareDecimals(valuePerRewardUnit, "0") < 0 || compareDecimals(valuePerRewardUnit, "1") > 0) {
      throw new BestCardAdapterError("INVALID_INPUT");
    }
  }

  return { category: input.category as BestCardCategory, valuePerRewardUnit, capStatus };
}

export async function getCurrentUserBestCardRanking(
  client: SupabaseClient,
  query: BestCardQuery,
): Promise<HostedBestCardRanking> {
  const { data, error } = await client.schema("app").rpc("list_current_user_best_card_rules", {
    input_category: query.category,
    input_value_per_reward_unit: query.valuePerRewardUnit,
    input_cap_status: query.capStatus,
  });
  if (error || !Array.isArray(data)) throw new BestCardAdapterError("LIST_FAILED");
  try {
    return rankBestCardRules(data.map(parseRule));
  } catch {
    throw new BestCardAdapterError("LIST_FAILED");
  }
}
