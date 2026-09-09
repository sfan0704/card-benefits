import type { SupabaseClient } from "@supabase/supabase-js";

import {
  compareDecimals,
  normalizeDecimal,
  subtractDecimals,
  type DecimalString,
} from "../../domain/shared/decimal.ts";

export const WELCOME_OFFER_TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
] as const;

export type WelcomeOfferProgressState =
  | "not_started"
  | "unknown"
  | "tracking"
  | "target_reached"
  | "completed"
  | "expired"
  | "cancelled";

export type WelcomeOfferCommandState = "unknown" | "completed" | "reopened" | "cancelled";

export interface WelcomeOfferTermsInput {
  startsOn: unknown;
  deadline: unknown;
  spendTarget: unknown;
  rewardAmount: unknown;
  rewardUnit: unknown;
  timezone: unknown;
}

export interface NormalizedWelcomeOfferTermsInput {
  startsOn: string;
  deadline: string;
  spendTarget: DecimalString;
  rewardAmount: DecimalString;
  rewardUnit: string;
  timezone: string;
}

export interface WelcomeOfferSummary extends NormalizedWelcomeOfferTermsInput {
  offerId: string;
  localToday: string;
  progressState: WelcomeOfferProgressState;
  reportedTotal: DecimalString | null;
  remainingAmount: DecimalString | null;
  daysRemaining: number;
  progressEventCount: number;
  termEventCount: number;
}

export type WelcomeOfferErrorCode = "INVALID_INPUT" | "LIST_FAILED" | "CREATE_FAILED" | "UPDATE_FAILED";

export class WelcomeOfferError extends Error {
  readonly code: WelcomeOfferErrorCode;

  constructor(code: WelcomeOfferErrorCode) {
    super(code);
    this.name = "WelcomeOfferError";
    this.code = code;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAIN_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const REWARD_UNIT_PATTERN = /^[a-z0-9][a-z0-9 .-]{0,39}$/;
const PROGRESS_STATES = new Set<WelcomeOfferProgressState>([
  "not_started",
  "unknown",
  "tracking",
  "target_reached",
  "completed",
  "expired",
  "cancelled",
]);
const COMMAND_STATES = new Set<WelcomeOfferCommandState>(["unknown", "completed", "reopened", "cancelled"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidPlainDate(value: string): boolean {
  const match = PLAIN_DATE_PATTERN.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1])
    && date.getUTCMonth() === Number(match[2]) - 1
    && date.getUTCDate() === Number(match[3]);
}

function normalizePositiveDecimal(value: unknown): DecimalString {
  if (typeof value !== "string") throw new WelcomeOfferError("INVALID_INPUT");
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > 64 || /[eE,]/.test(candidate)) {
    throw new WelcomeOfferError("INVALID_INPUT");
  }
  try {
    const normalized = normalizeDecimal(candidate);
    if (compareDecimals(normalized, "0") <= 0) throw new Error("not positive");
    return normalized;
  } catch {
    throw new WelcomeOfferError("INVALID_INPUT");
  }
}

export function normalizeWelcomeOfferTerms(input: WelcomeOfferTermsInput): NormalizedWelcomeOfferTermsInput {
  if (typeof input.startsOn !== "string" || !isValidPlainDate(input.startsOn)) {
    throw new WelcomeOfferError("INVALID_INPUT");
  }
  if (typeof input.deadline !== "string" || !isValidPlainDate(input.deadline) || input.deadline < input.startsOn) {
    throw new WelcomeOfferError("INVALID_INPUT");
  }
  if (typeof input.rewardUnit !== "string") throw new WelcomeOfferError("INVALID_INPUT");
  const rewardUnit = input.rewardUnit.trim().toLowerCase();
  if (!REWARD_UNIT_PATTERN.test(rewardUnit)) throw new WelcomeOfferError("INVALID_INPUT");
  if (typeof input.timezone !== "string" || input.timezone.length > 64) {
    throw new WelcomeOfferError("INVALID_INPUT");
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: input.timezone }).format();
  } catch {
    throw new WelcomeOfferError("INVALID_INPUT");
  }

  return {
    startsOn: input.startsOn,
    deadline: input.deadline,
    spendTarget: normalizePositiveDecimal(input.spendTarget),
    rewardAmount: normalizePositiveDecimal(input.rewardAmount),
    rewardUnit,
    timezone: input.timezone,
  };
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

function databaseInteger(value: unknown): number | null {
  const parsed = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  return typeof parsed === "number" && Number.isSafeInteger(parsed) ? parsed : null;
}

function parseWelcomeOffer(value: unknown): WelcomeOfferSummary {
  if (
    !isRecord(value)
    || typeof value.offer_id !== "string"
    || !UUID_PATTERN.test(value.offer_id)
    || typeof value.starts_on !== "string"
    || !isValidPlainDate(value.starts_on)
    || typeof value.deadline !== "string"
    || !isValidPlainDate(value.deadline)
    || value.deadline < value.starts_on
    || typeof value.reward_unit !== "string"
    || !REWARD_UNIT_PATTERN.test(value.reward_unit)
    || typeof value.timezone !== "string"
    || typeof value.local_today !== "string"
    || !isValidPlainDate(value.local_today)
    || typeof value.progress_state !== "string"
    || !PROGRESS_STATES.has(value.progress_state as WelcomeOfferProgressState)
  ) {
    throw new WelcomeOfferError("LIST_FAILED");
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value.timezone }).format();
  } catch {
    throw new WelcomeOfferError("LIST_FAILED");
  }

  const spendTarget = databaseDecimal(value.spend_target);
  const rewardAmount = databaseDecimal(value.reward_amount);
  const reportedTotal = value.reported_total === null ? null : databaseDecimal(value.reported_total);
  const remainingAmount = value.remaining_amount === null ? null : databaseDecimal(value.remaining_amount);
  const daysRemaining = databaseInteger(value.days_remaining);
  const progressEventCount = databaseInteger(value.progress_event_count);
  const termEventCount = databaseInteger(value.term_event_count);
  if (
    spendTarget === null
    || rewardAmount === null
    || compareDecimals(spendTarget, "0") <= 0
    || compareDecimals(rewardAmount, "0") <= 0
    || (reportedTotal === null) !== (remainingAmount === null)
    || (reportedTotal !== null && (
      compareDecimals(reportedTotal, "0") < 0
      || compareDecimals(
        remainingAmount as DecimalString,
        compareDecimals(reportedTotal, spendTarget) >= 0 ? "0" : subtractDecimals(spendTarget, reportedTotal),
      ) !== 0
    ))
    || (value.progress_state === "unknown" && reportedTotal !== null)
    || daysRemaining === null
    || progressEventCount === null
    || progressEventCount < 0
    || termEventCount === null
    || termEventCount < 0
  ) {
    throw new WelcomeOfferError("LIST_FAILED");
  }

  return {
    offerId: value.offer_id,
    startsOn: value.starts_on,
    deadline: value.deadline,
    spendTarget,
    rewardAmount,
    rewardUnit: value.reward_unit,
    timezone: value.timezone,
    localToday: value.local_today,
    progressState: value.progress_state as WelcomeOfferProgressState,
    reportedTotal,
    remainingAmount,
    daysRemaining,
    progressEventCount,
    termEventCount,
  };
}

function validateUuid(value: string): void {
  if (!UUID_PATTERN.test(value)) throw new WelcomeOfferError("INVALID_INPUT");
}

function termsRpcArgs(terms: NormalizedWelcomeOfferTermsInput): Record<string, unknown> {
  return {
    input_starts_on: terms.startsOn,
    input_deadline: terms.deadline,
    input_spend_target: terms.spendTarget,
    input_reward_amount: terms.rewardAmount,
    input_reward_unit: terms.rewardUnit,
    input_timezone: terms.timezone,
  };
}

export async function getCurrentUserCardWelcomeOffer(
  client: SupabaseClient,
  cardId: string,
): Promise<WelcomeOfferSummary | null> {
  validateUuid(cardId);
  const { data, error } = await client.schema("app").rpc("get_current_user_card_welcome_offer", {
    input_card_id: cardId,
  });
  if (error || !Array.isArray(data)) throw new WelcomeOfferError("LIST_FAILED");
  if (data.length === 0) return null;
  if (data.length !== 1) throw new WelcomeOfferError("LIST_FAILED");
  return parseWelcomeOffer(data[0]);
}

export async function createCurrentUserWelcomeOffer(
  client: SupabaseClient,
  cardId: string,
  rawTerms: WelcomeOfferTermsInput,
): Promise<string> {
  validateUuid(cardId);
  const terms = normalizeWelcomeOfferTerms(rawTerms);
  const { data, error } = await client.schema("app").rpc("create_current_user_welcome_offer", {
    input_card_id: cardId,
    ...termsRpcArgs(terms),
  });
  if (error || typeof data !== "string" || !UUID_PATTERN.test(data)) {
    throw new WelcomeOfferError("CREATE_FAILED");
  }
  return data;
}

export async function correctCurrentUserWelcomeOfferTerms(
  client: SupabaseClient,
  welcomeOfferId: string,
  rawTerms: WelcomeOfferTermsInput,
): Promise<number> {
  validateUuid(welcomeOfferId);
  const terms = normalizeWelcomeOfferTerms(rawTerms);
  const { data, error } = await client.schema("app").rpc("correct_current_user_welcome_offer_terms", {
    input_welcome_offer_id: welcomeOfferId,
    ...termsRpcArgs(terms),
  });
  const count = databaseInteger(data);
  if (error || count === null || count < 0 || count > 1) throw new WelcomeOfferError("UPDATE_FAILED");
  return count;
}

export async function setCurrentUserWelcomeOfferTotal(
  client: SupabaseClient,
  welcomeOfferId: string,
  rawTotal: unknown,
): Promise<number> {
  validateUuid(welcomeOfferId);
  if (typeof rawTotal !== "string") throw new WelcomeOfferError("INVALID_INPUT");
  const candidate = rawTotal.trim();
  if (candidate.length === 0 || candidate.length > 64 || /[eE,]/.test(candidate)) {
    throw new WelcomeOfferError("INVALID_INPUT");
  }
  let total: DecimalString;
  try {
    total = normalizeDecimal(candidate);
    if (compareDecimals(total, "0") < 0) throw new Error("negative");
  } catch {
    throw new WelcomeOfferError("INVALID_INPUT");
  }
  const { data, error } = await client.schema("app").rpc("set_current_user_welcome_offer_total", {
    input_welcome_offer_id: welcomeOfferId,
    input_reported_total: total,
  });
  const count = databaseInteger(data);
  if (error || count === null || count < 0 || count > 1) throw new WelcomeOfferError("UPDATE_FAILED");
  return count;
}

export async function setCurrentUserWelcomeOfferState(
  client: SupabaseClient,
  welcomeOfferId: string,
  rawState: unknown,
): Promise<number> {
  validateUuid(welcomeOfferId);
  if (typeof rawState !== "string" || !COMMAND_STATES.has(rawState as WelcomeOfferCommandState)) {
    throw new WelcomeOfferError("INVALID_INPUT");
  }
  const { data, error } = await client.schema("app").rpc("set_current_user_welcome_offer_state", {
    input_welcome_offer_id: welcomeOfferId,
    input_state: rawState,
  });
  const count = databaseInteger(data);
  if (error || count === null || count < 0 || count > 1) throw new WelcomeOfferError("UPDATE_FAILED");
  return count;
}
