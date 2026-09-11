import type { SupabaseClient } from "@supabase/supabase-js";

import {
  addDecimals,
  compareDecimals,
  normalizeDecimal,
  type DecimalString,
} from "../../domain/shared/decimal.ts";
import type { UsageProvenance } from "../../domain/benefits/usage-provenance.ts";
import { listCurrentUserBenefitUsageReports } from "./usage-report-adapter.ts";

export type ManualBenefitUsageState = "unknown" | "unused" | "partial" | "used" | "skipped" | "unavailable";
export type ManualBenefitUnit = "currency" | "points" | "uses";
export type ManualBenefitEnrollmentState = "not_required" | "unknown" | "enrolled" | "not_enrolled";
export type ManualBenefitAttentionState = "available" | "skipped" | "unavailable" | "unknown";

export interface ManualBenefitPeriodSummary {
  periodId: string;
  benefitDefinitionId: string;
  benefitName: string;
  startsOn: string;
  endsOn: string | null;
  allowance: DecimalString;
  unit: ManualBenefitUnit;
  currency: string | null;
  timezone: string;
  instructions: string;
  usageState: ManualBenefitUsageState;
  usedAmount: DecimalString | null;
  remainingAmount: DecimalString | null;
  eventCount: number;
  enrollmentRequired: boolean;
  enrollmentState: ManualBenefitEnrollmentState;
  enrollmentEventCount: number;
  lastReportedOn: string | null;
  lastReportedAt: string | null;
  usageProvenance: UsageProvenance | null;
}

export type ManualBenefitErrorCode = "INVALID_INPUT" | "LIST_FAILED" | "UPDATE_FAILED";

export class ManualBenefitError extends Error {
  readonly code: ManualBenefitErrorCode;

  constructor(code: ManualBenefitErrorCode) {
    super(code);
    this.name = "ManualBenefitError";
    this.code = code;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAIN_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_CURRENCY_PATTERN = /^[A-Z]{3}$/;
const UNITS = new Set<ManualBenefitUnit>(["currency", "points", "uses"]);
const USAGE_STATES = new Set<ManualBenefitUsageState>([
  "unknown",
  "unused",
  "partial",
  "used",
  "skipped",
  "unavailable",
]);
const ENROLLMENT_STATES = new Set<ManualBenefitEnrollmentState>([
  "not_required",
  "unknown",
  "enrolled",
  "not_enrolled",
]);
const ENROLLMENT_COMMAND_STATES = new Set<ManualBenefitEnrollmentState>([
  "unknown",
  "enrolled",
  "not_enrolled",
]);
const ATTENTION_STATES = new Set<ManualBenefitAttentionState>([
  "available",
  "skipped",
  "unavailable",
  "unknown",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidPlainDate(value: string): boolean {
  const match = PLAIN_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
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

function parseBenefitPeriod(value: unknown): ManualBenefitPeriodSummary {
  if (
    !isRecord(value)
    || typeof value.period_id !== "string"
    || !UUID_PATTERN.test(value.period_id)
    || typeof value.benefit_definition_id !== "string"
    || !UUID_PATTERN.test(value.benefit_definition_id)
    || typeof value.benefit_name !== "string"
    || value.benefit_name.trim().length === 0
    || typeof value.starts_on !== "string"
    || !isValidPlainDate(value.starts_on)
    || !(value.ends_on === null || (typeof value.ends_on === "string" && isValidPlainDate(value.ends_on)))
    || typeof value.unit !== "string"
    || !UNITS.has(value.unit as ManualBenefitUnit)
    || !(value.currency === null || typeof value.currency === "string")
    || typeof value.timezone !== "string"
    || !validTimezone(value.timezone)
    || typeof value.instructions !== "string"
    || value.instructions.trim().length === 0
    || typeof value.usage_state !== "string"
    || !USAGE_STATES.has(value.usage_state as ManualBenefitUsageState)
    || typeof value.enrollment_required !== "boolean"
    || typeof value.enrollment_state !== "string"
    || !ENROLLMENT_STATES.has(value.enrollment_state as ManualBenefitEnrollmentState)
  ) {
    throw new ManualBenefitError("LIST_FAILED");
  }

  const allowance = databaseDecimal(value.allowance);
  const usedAmount = value.used_amount === null ? null : databaseDecimal(value.used_amount);
  const remainingAmount = value.remaining_amount === null ? null : databaseDecimal(value.remaining_amount);
  const eventCount = databaseCount(value.event_count);
  const enrollmentEventCount = databaseCount(value.enrollment_event_count);
  const unit = value.unit as ManualBenefitUnit;
  const currency = value.currency;
  const usageState = value.usage_state as ManualBenefitUsageState;

  if (
    allowance === null
    || compareDecimals(allowance, "0") <= 0
    || eventCount === null
    || enrollmentEventCount === null
    || ((usedAmount === null) !== (remainingAmount === null))
    || (usedAmount !== null && (
      compareDecimals(usedAmount, "0") < 0
      || compareDecimals(remainingAmount as DecimalString, "0") < 0
      || compareDecimals(addDecimals(usedAmount, remainingAmount as DecimalString), allowance) !== 0
    ))
    || (usageState === "unknown" && usedAmount !== null)
    || (["unused", "partial", "used"].includes(usageState) && usedAmount === null)
    || (usageState === "unused" && usedAmount !== null && compareDecimals(usedAmount, "0") !== 0)
    || (usageState === "partial" && usedAmount !== null && (
      compareDecimals(usedAmount, "0") <= 0 || compareDecimals(usedAmount, allowance) >= 0
    ))
    || (usageState === "used" && usedAmount !== null && compareDecimals(usedAmount, allowance) !== 0)
    || (unit === "currency" && (currency === null || !ISO_CURRENCY_PATTERN.test(currency)))
    || (unit !== "currency" && currency !== null)
    || (!value.enrollment_required && value.enrollment_state !== "not_required")
    || (value.enrollment_required && value.enrollment_state === "not_required")
  ) {
    throw new ManualBenefitError("LIST_FAILED");
  }

  return {
    periodId: value.period_id,
    benefitDefinitionId: value.benefit_definition_id,
    benefitName: value.benefit_name,
    startsOn: value.starts_on,
    endsOn: value.ends_on,
    allowance,
    unit,
    currency,
    timezone: value.timezone,
    instructions: value.instructions,
    usageState,
    usedAmount,
    remainingAmount,
    eventCount,
    enrollmentRequired: value.enrollment_required,
    enrollmentState: value.enrollment_state as ManualBenefitEnrollmentState,
    enrollmentEventCount,
    lastReportedOn: null,
    lastReportedAt: null,
    usageProvenance: null,
  };
}

export function normalizeReportedBenefitTotal(value: unknown): DecimalString {
  if (typeof value !== "string") throw new ManualBenefitError("INVALID_INPUT");
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > 64) throw new ManualBenefitError("INVALID_INPUT");
  try {
    const normalized = normalizeDecimal(candidate);
    if (compareDecimals(normalized, "0") < 0) throw new Error("negative");
    return normalized;
  } catch {
    throw new ManualBenefitError("INVALID_INPUT");
  }
}

export async function listCurrentUserCardBenefits(
  client: SupabaseClient,
  cardId: string,
): Promise<readonly ManualBenefitPeriodSummary[]> {
  if (!UUID_PATTERN.test(cardId)) throw new ManualBenefitError("INVALID_INPUT");
  try {
    const [{ data, error }, reports] = await Promise.all([
      client.schema("app").rpc("list_current_user_card_benefits", { input_card_id: cardId }),
      listCurrentUserBenefitUsageReports(client),
    ]);
    if (error || !Array.isArray(data)) throw new Error("LIST_FAILED");
    return data.map(parseBenefitPeriod).map((benefit) => {
      const report = reports.get(benefit.periodId);
      return { ...benefit, lastReportedOn: report?.lastReportedOn ?? null, lastReportedAt: report?.lastReportedAt ?? null, usageProvenance: report?.provenance ?? null };
    });
  } catch {
    throw new ManualBenefitError("LIST_FAILED");
  }
}

export async function setCurrentUserBenefitTotal(
  client: SupabaseClient,
  benefitPeriodId: string,
  rawReportedTotal: unknown,
): Promise<string> {
  if (!UUID_PATTERN.test(benefitPeriodId)) throw new ManualBenefitError("INVALID_INPUT");
  const reportedTotal = normalizeReportedBenefitTotal(rawReportedTotal);
  const { data, error } = await client.schema("app").rpc("set_current_user_benefit_total", {
    input_benefit_period_id: benefitPeriodId,
    input_reported_total: reportedTotal,
  });
  if (error || typeof data !== "string" || !UUID_PATTERN.test(data)) {
    throw new ManualBenefitError("UPDATE_FAILED");
  }
  return data;
}

function validatePeriodId(value: string): void {
  if (!UUID_PATTERN.test(value)) throw new ManualBenefitError("INVALID_INPUT");
}

function parseInsertedEventCount(data: unknown): number {
  const eventCount = databaseCount(data);
  if (eventCount === null) throw new ManualBenefitError("UPDATE_FAILED");
  return eventCount;
}

export async function setCurrentUserBenefitEnrollment(
  client: SupabaseClient,
  benefitPeriodId: string,
  state: unknown,
): Promise<number> {
  validatePeriodId(benefitPeriodId);
  if (typeof state !== "string" || !ENROLLMENT_COMMAND_STATES.has(state as ManualBenefitEnrollmentState)) {
    throw new ManualBenefitError("INVALID_INPUT");
  }
  const { data, error } = await client.schema("app").rpc("set_current_user_benefit_enrollment", {
    input_benefit_period_id: benefitPeriodId,
    input_state: state,
  });
  if (error) throw new ManualBenefitError("UPDATE_FAILED");
  return parseInsertedEventCount(data);
}

export async function setCurrentUserBenefitAttentionState(
  client: SupabaseClient,
  benefitPeriodId: string,
  state: unknown,
): Promise<number> {
  validatePeriodId(benefitPeriodId);
  if (typeof state !== "string" || !ATTENTION_STATES.has(state as ManualBenefitAttentionState)) {
    throw new ManualBenefitError("INVALID_INPUT");
  }
  const { data, error } = await client.schema("app").rpc("set_current_user_benefit_attention_state", {
    input_benefit_period_id: benefitPeriodId,
    input_state: state,
  });
  if (error) throw new ManualBenefitError("UPDATE_FAILED");
  return parseInsertedEventCount(data);
}
