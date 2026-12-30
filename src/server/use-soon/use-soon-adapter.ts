import type { SupabaseClient } from "@supabase/supabase-js";

import { addDecimals, compareDecimals, normalizeDecimal, type DecimalString } from "../../domain/shared/decimal.ts";
import { parsePlainDate, type PlainDate } from "../../domain/shared/plain-date.ts";
import { evaluateUseSoonEvidence } from "../../domain/use-soon/evidence.ts";
import { setCurrentUserBenefitTotal } from "../benefits/manual-benefit-adapter.ts";
import { listCurrentUserBenefitUsageReports } from "../benefits/usage-report-adapter.ts";
import type { UsageConfidence, UsageProvenance } from "../../domain/benefits/usage-provenance.ts";

export type UseSoonBenefitUsageState = "unknown" | "unused" | "partial";
export type UseSoonBenefitUnit = "currency" | "points" | "uses";
export type UseSoonCatalogStatus = "verified" | "stale";
export type UseSoonEnrollmentState = "not_required" | "unknown" | "enrolled" | "not_enrolled";

export interface UseSoonBenefitSummary {
  periodId: string;
  cardId: string;
  issuerName: string;
  productName: string;
  nickname: string | null;
  benefitDefinitionId: string;
  benefitName: string;
  startsOn: PlainDate;
  endsOn: PlainDate | null;
  allowance: DecimalString;
  unit: UseSoonBenefitUnit;
  currency: string | null;
  timezone: string;
  instructions: string;
  usageState: UseSoonBenefitUsageState;
  usedAmount: DecimalString | null;
  remainingAmount: DecimalString | null;
  eventCount: number;
  enrollmentRequired: boolean;
  enrollmentState: UseSoonEnrollmentState;
  enrollmentEventCount: number;
  catalogStatus: UseSoonCatalogStatus;
  catalogVerifiedOn: PlainDate | null;
  catalogNextVerificationOn: PlainDate | null;
  lastReportedOn: PlainDate | null;
  lastReportedAt: string | null;
  usageProvenance: UsageProvenance | null;
  usageConfidence: UsageConfidence | null;
}

export class UseSoonError extends Error {
  constructor() {
    super("LIST_FAILED");
    this.name = "UseSoonError";
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_CURRENCY_PATTERN = /^[A-Z]{3}$/;
const UNITS = new Set<UseSoonBenefitUnit>(["currency", "points", "uses"]);
const USAGE_STATES = new Set<UseSoonBenefitUsageState>(["unknown", "unused", "partial"]);
const CATALOG_STATUSES = new Set<UseSoonCatalogStatus>(["verified", "stale"]);
const ENROLLMENT_STATES = new Set<UseSoonEnrollmentState>(["not_required", "unknown", "enrolled", "not_enrolled"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validPlainDate(value: unknown): value is PlainDate {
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

function parseUseSoonBenefit(value: unknown): UseSoonBenefitSummary {
  if (
    !isRecord(value)
    || typeof value.period_id !== "string"
    || !UUID_PATTERN.test(value.period_id)
    || typeof value.user_card_id !== "string"
    || !UUID_PATTERN.test(value.user_card_id)
    || typeof value.issuer_name !== "string"
    || value.issuer_name.trim().length === 0
    || typeof value.product_name !== "string"
    || value.product_name.trim().length === 0
    || !(value.nickname === null || typeof value.nickname === "string")
    || typeof value.benefit_definition_id !== "string"
    || !UUID_PATTERN.test(value.benefit_definition_id)
    || typeof value.benefit_name !== "string"
    || value.benefit_name.trim().length === 0
    || !validPlainDate(value.starts_on)
    || !(value.ends_on === null || validPlainDate(value.ends_on))
    || typeof value.unit !== "string"
    || !UNITS.has(value.unit as UseSoonBenefitUnit)
    || !(value.currency === null || typeof value.currency === "string")
    || typeof value.timezone !== "string"
    || !validTimezone(value.timezone)
    || typeof value.instructions !== "string"
    || value.instructions.trim().length === 0
    || typeof value.usage_state !== "string"
    || !USAGE_STATES.has(value.usage_state as UseSoonBenefitUsageState)
    || typeof value.catalog_status !== "string"
    || !CATALOG_STATUSES.has(value.catalog_status as UseSoonCatalogStatus)
    || typeof value.enrollment_required !== "boolean"
    || typeof value.enrollment_state !== "string"
    || !ENROLLMENT_STATES.has(value.enrollment_state as UseSoonEnrollmentState)
    || !(value.catalog_verified_on === null || validPlainDate(value.catalog_verified_on))
    || !(value.catalog_next_verification_on === null || validPlainDate(value.catalog_next_verification_on))
  ) {
    throw new UseSoonError();
  }

  const allowance = databaseDecimal(value.allowance);
  const usedAmount = value.used_amount === null ? null : databaseDecimal(value.used_amount);
  const remainingAmount = value.remaining_amount === null ? null : databaseDecimal(value.remaining_amount);
  const eventCount = databaseCount(value.event_count);
  const enrollmentEventCount = databaseCount(value.enrollment_event_count);
  const unit = value.unit as UseSoonBenefitUnit;
  const usageState = value.usage_state as UseSoonBenefitUsageState;

  if (
    allowance === null
    || compareDecimals(allowance, "0") <= 0
    || eventCount === null
    || enrollmentEventCount === null
    || ((usedAmount === null) !== (remainingAmount === null))
    || (usageState === "unknown" && usedAmount !== null)
    || (usageState !== "unknown" && usedAmount === null)
    || (usedAmount !== null && (
      compareDecimals(usedAmount, "0") < 0
      || compareDecimals(remainingAmount as DecimalString, "0") <= 0
      || compareDecimals(usedAmount, allowance) >= 0
      || compareDecimals(addDecimals(usedAmount, remainingAmount as DecimalString), allowance) !== 0
    ))
    || (usageState === "unused" && usedAmount !== null && compareDecimals(usedAmount, "0") !== 0)
    || (usageState === "partial" && usedAmount !== null && compareDecimals(usedAmount, "0") <= 0)
    || (unit === "currency" && (value.currency === null || !ISO_CURRENCY_PATTERN.test(value.currency as string)))
    || (unit !== "currency" && value.currency !== null)
    || (!value.enrollment_required && value.enrollment_state !== "not_required")
    || (value.enrollment_required && value.enrollment_state === "not_required")
  ) {
    throw new UseSoonError();
  }

  return {
    periodId: value.period_id,
    cardId: value.user_card_id,
    issuerName: value.issuer_name,
    productName: value.product_name,
    nickname: value.nickname,
    benefitDefinitionId: value.benefit_definition_id,
    benefitName: value.benefit_name,
    startsOn: value.starts_on,
    endsOn: value.ends_on,
    allowance,
    unit,
    currency: value.currency,
    timezone: value.timezone,
    instructions: value.instructions,
    usageState,
    usedAmount,
    remainingAmount,
    eventCount,
    enrollmentRequired: value.enrollment_required,
    enrollmentState: value.enrollment_state as UseSoonEnrollmentState,
    enrollmentEventCount,
    catalogStatus: value.catalog_status as UseSoonCatalogStatus,
    catalogVerifiedOn: value.catalog_verified_on,
    catalogNextVerificationOn: value.catalog_next_verification_on,
    lastReportedOn: null,
    lastReportedAt: null,
    usageProvenance: null,
    usageConfidence: null,
  };
}

export async function listCurrentUserUseSoonBenefits(
  client: SupabaseClient,
): Promise<readonly UseSoonBenefitSummary[]> {
  try {
    const [{ data, error }, reports] = await Promise.all([
      client.schema("app").rpc("list_current_user_use_soon_benefits"),
      listCurrentUserBenefitUsageReports(client),
    ]);
    if (error || !Array.isArray(data)) throw new Error("LIST_FAILED");
    return data.map(parseUseSoonBenefit).map((benefit) => {
      const report = reports.get(benefit.periodId);
      return {
        ...benefit,
        lastReportedOn: report?.lastReportedOn ?? null,
        lastReportedAt: report?.lastReportedAt ?? null,
        usageProvenance: report?.provenance ?? null,
        usageConfidence: report?.confidence ?? null,
      };
    });
  } catch {
    throw new UseSoonError();
  }
}


// Recheck the displayed total before submitting a regular manual report.
export async function reconfirmCurrentUserUseSoonUsage(
  client: SupabaseClient,
  expected: { periodId: string; reportedAt: string | null; reportedTotal: string | null },
  now: Date,
): Promise<string | null> {
  const { periodId, reportedAt, reportedTotal } = expected;
  if (!UUID_PATTERN.test(periodId) || reportedAt === null || reportedTotal === null) return null;

  const benefits = await listCurrentUserUseSoonBenefits(client);
  const benefit = benefits.find((row) => row.periodId === periodId);
  if (benefit === undefined || benefit.lastReportedAt !== reportedAt || benefit.usedAmount !== reportedTotal) return null;

  const { active, staleReport } = evaluateUseSoonEvidence(benefit, now);
  if (!active || !staleReport) return null;

  await setCurrentUserBenefitTotal(client, periodId, benefit.usedAmount);
  return benefit.cardId;
}
