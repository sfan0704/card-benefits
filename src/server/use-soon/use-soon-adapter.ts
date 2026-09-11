import type { SupabaseClient } from "@supabase/supabase-js";

import { addDecimals, compareDecimals, normalizeDecimal, type DecimalString } from "../../domain/shared/decimal.ts";
import { addDays, parsePlainDate, type PlainDate } from "../../domain/shared/plain-date.ts";
import { rankUseSoonActions, type UseSoonReason } from "../../domain/use-soon/prioritize.ts";
import { isUsageReportStale } from "../../domain/benefits/report-freshness.ts";
import { listCurrentUserBenefitUsageReports } from "../benefits/usage-report-adapter.ts";
import type { UsageProvenance } from "../../domain/benefits/usage-provenance.ts";

export type UseSoonBenefitUsageState = "unknown" | "unused" | "partial";
export type UseSoonBenefitUnit = "currency" | "points" | "uses";
export type UseSoonCatalogStatus = "verified" | "stale";
export type UseSoonAttentionTone = "urgent" | "soon" | "setup" | "review";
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
}

export interface UseSoonBenefitItemViewModel {
  id: string;
  cardId: string;
  tone: UseSoonAttentionTone;
  eyebrow: string;
  title: string;
  cardName: string;
  dueLabel: string;
  valueLabel: string;
  detail: string;
  actionLabel: string;
  href: string;
  knowledge: "confirmed" | "unknown";
  allowance: DecimalString;
  usedAmount: DecimalString | null;
  lastReportedAt: string | null;
  usageProvenance: UsageProvenance | null;
}

export interface UseSoonDashboardViewModel {
  asOf: PlainDate;
  unclaimedUsdTotal: DecimalString;
  nearestDeadline: PlainDate | null;
  attentionCount: number;
  unknownUsageCount: number;
  dueSoonCount: number;
  catalogReviewCount: number;
  enrollmentAttentionCount: number;
  items: readonly UseSoonBenefitItemViewModel[];
  staleReports: readonly UseSoonBenefitItemViewModel[];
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
      return { ...benefit, lastReportedOn: report?.lastReportedOn ?? null, lastReportedAt: report?.lastReportedAt ?? null, usageProvenance: report?.provenance ?? null };
    });
  } catch {
    throw new UseSoonError();
  }
}

function formatDate(value: PlainDate): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatAmount(amount: DecimalString, unit: UseSoonBenefitUnit, currency: string | null): string {
  const numericAmount = Number(amount);
  if (unit === "currency" && currency !== null && Number.isFinite(numericAmount)) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(numericAmount);
  }
  const suffix = unit === "points" ? " points" : unit === "uses" ? " uses" : ` ${currency ?? "currency"}`;
  return `${amount}${suffix}`;
}

function reasonFor(benefit: UseSoonBenefitSummary): UseSoonReason {
  if (benefit.enrollmentRequired && benefit.enrollmentState !== "enrolled") return "enrollment_required";
  return benefit.catalogStatus === "stale" ? "catalog_verification" : "benefit_expiring";
}

export function buildUseSoonDashboard(
  benefits: readonly UseSoonBenefitSummary[],
  asOf: PlainDate,
): UseSoonDashboardViewModel {
  parsePlainDate(asOf);
  const byId = new Map(benefits.map((benefit) => [benefit.periodId, benefit]));
  if (byId.size !== benefits.length) throw new UseSoonError();

  const ranked = rankUseSoonActions(
    benefits.map((benefit) => ({
      id: benefit.periodId,
      reason: reasonFor(benefit),
      title: benefit.benefitName,
      cardName: benefit.nickname === null
        ? `${benefit.issuerName} ${benefit.productName}`
        : `${benefit.nickname} · ${benefit.issuerName} ${benefit.productName}`,
      benefitName: benefit.benefitName,
      dueOn: benefit.endsOn === null ? null : addDays(benefit.endsOn, -1),
      estimatedValue: benefit.unit === "currency" ? benefit.remainingAmount : null,
    })),
    asOf,
  );

  const items = ranked.map((action): UseSoonBenefitItemViewModel => {
    const benefit = byId.get(action.id);
    if (benefit === undefined) throw new UseSoonError();
    const isUnknown = benefit.usageState === "unknown";
    const needsEnrollment = benefit.enrollmentRequired && benefit.enrollmentState !== "enrolled";
    const tone: UseSoonAttentionTone = needsEnrollment
      ? "setup"
      : benefit.catalogStatus === "stale"
      ? "review"
      : action.urgency === "today" || action.urgency === "overdue"
        ? "urgent"
        : action.urgency === "soon" ? "soon" : "review";
    const eyebrow = needsEnrollment
      ? benefit.enrollmentState === "unknown" ? "Enrollment status unknown" : "Enrollment needed"
      : benefit.catalogStatus === "stale"
      ? "Catalog review needed"
      : isUnknown
        ? "Usage unknown"
        : action.daysRemaining === null
          ? "No fixed deadline"
          : action.daysRemaining === 0
            ? "Due today"
            : action.daysRemaining === 1 ? "1 day left" : `${action.daysRemaining} days left`;
    const valueLabel = benefit.remainingAmount === null
      ? `Up to ${formatAmount(benefit.allowance, benefit.unit, benefit.currency)}`
      : `${formatAmount(benefit.remainingAmount, benefit.unit, benefit.currency)} confirmed remaining`;
    const detail = needsEnrollment
      ? benefit.enrollmentState === "unknown"
        ? `Confirm whether this benefit is enrolled before relying on it. ${benefit.instructions}`
        : `This benefit requires enrollment before eligible use. ${benefit.instructions}`
      : benefit.catalogStatus === "stale"
      ? `Catalog terms need review before you rely on this value. ${benefit.instructions}`
      : isUnknown
        ? "No usage total has been reported. Unknown is kept separate from unused."
        : benefit.usageState === "unused"
          ? `You confirmed zero used. ${benefit.instructions}`
          : `Usage is based only on your cumulative report. ${benefit.instructions}`;

    return {
      id: benefit.periodId,
      cardId: benefit.cardId,
      tone,
      eyebrow,
      title: benefit.benefitName,
      cardName: action.cardName,
      dueLabel: action.dueOn === null ? "No fixed deadline" : `Use by ${formatDate(action.dueOn)}`,
      valueLabel,
      detail,
      actionLabel: needsEnrollment ? "Update enrollment" : "Report usage",
      href: `/cards/${benefit.cardId}`,
      knowledge: isUnknown || benefit.enrollmentState === "unknown" ? "unknown" : "confirmed",
      allowance: benefit.allowance,
      usedAmount: benefit.usedAmount,
      lastReportedAt: benefit.lastReportedAt,
      usageProvenance: benefit.usageProvenance,
    };
  });

  const staleReports = items.filter((item) => {
    const benefit = byId.get(item.id);
    return benefit !== undefined && isUsageReportStale(benefit, asOf);
  });

  return {
    asOf,
    unclaimedUsdTotal: benefits.reduce((total, benefit) => (
      benefit.unit === "currency" && benefit.currency === "USD"
        ? addDecimals(total, benefit.remainingAmount ?? benefit.allowance)
        : total
    ), "0" as DecimalString),
    nearestDeadline: ranked
      .map(({ dueOn }) => dueOn)
      .filter((value): value is PlainDate => value !== null)
      .sort()[0] ?? null,
    attentionCount: items.length,
    unknownUsageCount: benefits.filter(({ usageState }) => usageState === "unknown").length,
    dueSoonCount: ranked.filter(({ daysRemaining }) => daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 30).length,
    catalogReviewCount: benefits.filter(({ catalogStatus }) => catalogStatus === "stale").length,
    enrollmentAttentionCount: benefits.filter(({ enrollmentRequired, enrollmentState }) => (
      enrollmentRequired && enrollmentState !== "enrolled"
    )).length,
    items,
    staleReports,
  };
}
