import { isUsageReportStale } from "../benefits/report-freshness.ts";
import type { UsageConfidence, UsageProvenance } from "../benefits/usage-provenance.ts";
import { addDecimals, type DecimalString } from "../shared/decimal.ts";
import { addDays, type PlainDate } from "../shared/plain-date.ts";
import { rankUseSoonActions, type UseSoonAction } from "./prioritize.ts";

interface UseSoonEvidence {
  startsOn: PlainDate;
  endsOn: PlainDate | null;
  usageState: "unknown" | "unused" | "partial";
  usedAmount: DecimalString | null;
  remainingAmount: DecimalString | null;
  enrollmentRequired: boolean;
  enrollmentState: string;
  catalogStatus: "verified" | "stale";
  catalogVerifiedOn: PlainDate | null;
  catalogNextVerificationOn: PlainDate | null;
  lastReportedOn: PlainDate | null;
  lastReportedAt: string | null;
  usageProvenance: UsageProvenance | null;
  usageConfidence: UsageConfidence | null;
  timezone: string;
}

export function evaluateUseSoonEvidence(benefit: UseSoonEvidence, now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: benefit.timezone,
    calendar: "iso8601",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const datePart = (type: "year" | "month" | "day") => parts.find((part) => part.type === type)?.value;
  const asOf = `${datePart("year")}-${datePart("month")}-${datePart("day")}`;
  const active = benefit.startsOn <= asOf && (benefit.endsOn === null || asOf < benefit.endsOn);
  const currentTerms = benefit.catalogStatus === "verified"
    && benefit.catalogVerifiedOn !== null
    && benefit.catalogVerifiedOn <= asOf
    && benefit.catalogNextVerificationOn !== null
    && asOf <= benefit.catalogNextVerificationOn;
  const needsEnrollment = benefit.enrollmentRequired && benefit.enrollmentState !== "enrolled";
  const reportDate = benefit.lastReportedOn;
  const hasDatedManualReport = benefit.usageState !== "unknown"
    && benefit.usedAmount !== null
    && benefit.usageProvenance === "user_reported"
    && benefit.usageConfidence === "confirmed"
    && reportDate !== null
    && benefit.startsOn <= reportDate
    && reportDate <= asOf
    && benefit.lastReportedAt !== null
    && Date.parse(benefit.lastReportedAt) <= now.valueOf();
  const staleReport = hasDatedManualReport && isUsageReportStale(benefit, asOf);
  const currentReport = hasDatedManualReport && !staleReport;
  const supportedRemaining = active && currentTerms && !needsEnrollment && currentReport
    ? benefit.remainingAmount
    : null;

  return { asOf, active, currentTerms, needsEnrollment, staleReport, currentReport, supportedRemaining };
}

interface UseSoonQueueBenefit extends Pick<UseSoonAction, "id" | "title" | "cardName"> {
  evidence: ReturnType<typeof evaluateUseSoonEvidence>;
  endsOn: PlainDate | null;
  unit: string;
  currency: string | null;
}

export function rankUseSoonBenefitQueue(benefits: readonly UseSoonQueueBenefit[], asOf: PlainDate) {
  const ranked = rankUseSoonActions(benefits.filter(({ evidence }) => evidence.active).map((benefit) => {
    const { id, title, cardName, evidence, endsOn, unit, currency } = benefit;
    return {
      id, title, cardName, benefitName: title, asOf: evidence.asOf,
      reason: !evidence.currentTerms ? "catalog_verification"
        : evidence.needsEnrollment ? "enrollment_required" : "benefit_expiring",
      dueOn: evidence.currentTerms && endsOn !== null ? addDays(endsOn, -1) : null,
      estimatedValue: unit === "currency" && currency === "USD" ? evidence.supportedRemaining : null,
    };
  }), asOf);

  // Catalog review blocks enrollment and expiry guidance for this queue.
  return ranked.filter(({ reason }) => reason === "catalog_verification")
    .concat(ranked.filter(({ reason }) => reason !== "catalog_verification"));
}

interface ReportedRemainder {
  unit: string;
  currency: string | null;
  supportedRemaining: DecimalString | null;
}

export function sumReportedUsdRemainders(rows: readonly ReportedRemainder[]): DecimalString | null {
  let total: DecimalString | null = null;
  for (const row of rows) {
    if (row.unit === "currency" && row.currency === "USD" && row.supportedRemaining !== null) {
      total = addDecimals(total ?? "0", row.supportedRemaining);
    }
  }
  return total;
}
