import { resolveReminderOccurrence } from "../reminders/schedule.ts";
import { addDecimals, compareDecimals, subtractDecimals, type DecimalString } from "../shared/decimal.ts";
import { addDays, parsePlainDate, type PlainDate } from "../shared/plain-date.ts";
import type { FixedBenefitPeriod } from "./periods.ts";
import { isUsageReportStale } from "./report-freshness.ts";
import {
  isPeriodDate, normalizeInstant, normalizeMoney, resolveResyAttributions, resolveResyReports,
  type ResyAttribution, type ResyEvidenceClock, type ResyUsageReport,
} from "./resy-evidence.ts";
import type { UsageObservation, UsageProvenance } from "./usage-provenance.ts";

interface DatedEvidence<Source extends string> {
  source: Source;
  observedOn: PlainDate;
}

interface ResyTerms {
  state: "verified" | "stale";
  verifiedOn: PlainDate | null;
  verifiedThrough: PlainDate | null;
  tockEligibleFrom: PlainDate | null;
  postingWindowDays: number;
}

export interface ResyPurchase {
  paymentKey: string;
  alreadyPlanned: boolean;
  chargeOn: PlainDate;
  channel: "direct" | "resy_pay" | "direct_tock" | "other";
  cost: DecimalString;
  eligibility: (DatedEvidence<"issuer_reported" | "venue_check"> & {
    state: "eligible" | "ineligible" | "unknown";
    forChargeOn: PlainDate;
  }) | null;
  comparison: { originalCost: DecimalString | null } | null;
}

interface ResyAttention {
  optedIn: boolean;
  enabled: boolean;
  leadDays: number;
  snoozedUntil: PlainDate | null;
  dismissedExpiryDueOn: PlainDate | null;
  spendingReminderSent: boolean;
  unresolvedFollowUpSent: boolean;
}

export interface ResyAssessmentInput {
  now: string;
  currency: "USD";
  /** An atomic, normalized snapshot for one account-wide cap shared across all cards. */
  period: FixedBenefitPeriod;
  allowance: DecimalString;
  terms: ResyTerms;
  coverage: (DatedEvidence<UsageProvenance> & { state: "complete" | "incomplete"; coveredThrough: PlainDate }) | null;
  enrollment: (DatedEvidence<"issuer_reported" | "user_reported"> & {
    state: "active" | "requested" | "inactive" | "unknown";
  }) | null;
  reports: readonly ResyUsageReport[];
  attributions: readonly ResyAttribution[];
  purchase: ResyPurchase | null;
  /** Upstream supplies the attention state for this owner, benefit and period across all clients. */
  attention: ResyAttention | null;
}

type Decision = "ACT" | "WAIT" | "SKIP" | "UNKNOWN";

const explanations = {
  invalid_evidence: "Verify the dates, amounts and attribution in the period evidence.",
  period_inactive: "The benefit period is outside its eligible dates.",
  uncertain_period: "Verify which benefit period the issuer assigned to the payment.",
  usage_conflict: "Reconcile the conflicting cumulative reports before using the credit.",
  pending_adjustment: "Confirm the linked issuer reversal before relying on any restored credit.",
  coverage_incomplete: "Verify activity coverage for every card sharing the allowance.",
  terms_unverified: "Reverify the current benefit terms.",
  enrollment_unconfirmed: "Confirm that enrollment is active.",
  usage_missing: "Obtain a dated cumulative report for this period.",
  usage_unconfirmed: "Verify the cumulative usage amount.",
  usage_stale: "Refresh the dated cumulative usage report.",
  allowance_exhausted: "The shared allowance is fully used.",
  credit_pending: "Watch for a possible credit before considering another payment.",
  no_purchase: "There is no planned purchase to assess.",
  purchase_outside_period: "Assess the payment in the period that covers its charge date.",
  purchase_attributed: "This payment already has a credit attribution.",
  no_payment: "A free reservation does not use the credit.",
  purchase_ineligible: "The proposed payment does not qualify under the supplied terms.",
  eligibility_unconfirmed: "Verify the venue and payment eligibility at purchase.",
  comparison_unknown: "Verify the cost of the existing plan before comparing.",
  replacement_costs_more: "The change costs more even with the full supported credit.",
  purchase_unplanned: "Use the credit only for a purchase you already planned.",
  planned_eligible_purchase: "The current evidence supports conditional credit toward the planned payment. Recheck eligibility at purchase.",
} as const;

type Reason = keyof typeof explanations;

export interface ResyAssessment {
  decision: Decision;
  reason: Reason;
  explanation: string;
  assessedAt: string | null;
  asOf: PlainDate | null;
  period: FixedBenefitPeriod;
  currency: "USD";
  allowance: DecimalString | null;
  usage: UsageObservation | null;
  conflicts: readonly UsageObservation[];
  basis: {
    usage: "issuer_reported" | "user_reported" | "matched_credits_inferred" | "unverified_inference" | null;
    terms: ResyTerms;
    coverage: ResyAssessmentInput["coverage"];
    enrollment: ResyAssessmentInput["enrollment"];
    eligibility: ResyPurchase["eligibility"];
  };
  supportedRemainder: DecimalString | null;
  conditionalRemainder: DecimalString | null;
  conditionalCredit: DecimalString | null;
  conditionalNetCost: DecimalString | null;
  attention: {
    spendingReminder: "due" | "suppress" | "cancel";
    unresolvedFollowUp: "due" | "watch" | "none";
    followUpOn: PlainDate | null;
  };
}

function assessmentClock(now: string, timezone: string): ResyEvidenceClock {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, calendar: "iso8601", numberingSystem: "latn",
    year: "numeric", month: "2-digit", day: "2-digit",
  });
  const formatLocalDate = (timestamp: string) => {
    const parts = formatter.formatToParts(new Date(timestamp));
    const part = (type: "year" | "month" | "day") => parts.find((entry) => entry.type === type)?.value;
    return `${part("year")?.padStart(4, "0")}-${part("month")}-${part("day")}`;
  };
  const normalized = normalizeInstant(now);
  const asOf = formatLocalDate(normalized);
  parsePlainDate(asOf);
  return { now: normalized, asOf, formatLocalDate };
}

function wasObserved(evidence: DatedEvidence<string>, asOf: PlainDate): boolean {
  parsePlainDate(evidence.observedOn);
  return evidence.source.trim() !== "" && evidence.observedOn <= asOf;
}

function currentTerms(terms: ResyTerms, asOf: PlainDate): boolean {
  if (terms.state !== "verified" || terms.verifiedOn === null || terms.verifiedThrough === null) return false;
  parsePlainDate(terms.verifiedOn);
  parsePlainDate(terms.verifiedThrough);
  return terms.verifiedOn <= asOf && asOf <= terms.verifiedThrough;
}

function minimum(a: DecimalString, b: DecimalString): DecimalString {
  return compareDecimals(a, b) < 0 ? a : b;
}

function attentionDecision(
  input: ResyAssessmentInput,
  asOf: PlainDate,
  decision: Decision,
  reason: Reason,
  followUpOn: PlainDate | null,
): ResyAssessment["attention"] {
  const { attention, period } = input;
  const cancel = reason === "allowance_exhausted" || (period.endsOn !== null && asOf >= period.endsOn);
  const allowed = attention?.optedIn && attention.enabled;
  const mayFollowUp = allowed && !attention.unresolvedFollowUpSent
    && (attention.snoozedUntil === null || isObservedDate(attention.snoozedUntil, asOf));
  const unresolvedFollowUp = followUpOn === null ? "none" : mayFollowUp && asOf >= followUpOn ? "due" : "watch";

  let spendingReminder: ResyAssessment["attention"]["spendingReminder"] = cancel ? "cancel" : "suppress";
  if (decision === "ACT" && allowed && !attention.spendingReminderSent && period.endsOn !== null) {
    try {
      const occurrence = resolveReminderOccurrence({
        id: period.periodKey,
        targetId: period.periodKey,
        targetType: "benefit_period",
        reason: "benefit_expiration",
        title: "Benefit expiration",
        dueOn: addDays(period.endsOn, -1),
        leadDays: attention.leadDays,
        enabled: attention.enabled,
        snoozedUntil: attention.snoozedUntil,
        dismissedOccurrenceDueOn: attention.dismissedExpiryDueOn,
      }, asOf);
      if (occurrence.state === "due") spendingReminder = "due";
    } catch {
      // Unusable attention settings cannot prevent an otherwise supported on-demand answer.
    }
  }
  return { spendingReminder, unresolvedFollowUp, followUpOn };
}

function isObservedDate(date: PlainDate, asOf: PlainDate): boolean {
  try {
    parsePlainDate(date);
    return date <= asOf;
  } catch {
    return false;
  }
}

function assessPurchase(input: ResyAssessmentInput, result: ResyAssessment, clock: ResyEvidenceClock): ResyAssessment {
  const { period, terms, coverage, enrollment, purchase } = input;
  const { asOf } = clock;
  const allowance = normalizeMoney(input.allowance);
  parsePlainDate(period.startsOn);
  if (period.endsOn !== null) parsePlainDate(period.endsOn);
  if (allowance === "0" || input.currency !== "USD" || !period.periodKey.trim()
    || (period.endsOn !== null && period.endsOn <= period.startsOn)) {
    throw new Error("Invalid period or allowance");
  }
  result.allowance = allowance;
  result.assessedAt = clock.now;
  result.asOf = asOf;
  const active = isPeriodDate(period, asOf);
  const termsAreCurrent = currentTerms(terms, asOf);
  const attributions = resolveResyAttributions(input.attributions, period, allowance, clock);
  const { effective, conflicts, undated, invalid } = resolveResyReports(input.reports, attributions.report, period, allowance, clock);
  result.usage = effective;
  result.conflicts = conflicts;
  const fromMatchedCredits = effective !== null && effective === attributions.report;
  result.basis.usage = effective?.provenance === "transaction_inferred"
    ? fromMatchedCredits ? "matched_credits_inferred" : "unverified_inference"
    : effective?.provenance ?? null;
  const confirmed = effective?.provenance === "transaction_inferred"
    ? fromMatchedCredits
    : effective?.confidence === "confirmed";
  const exhausted = confirmed && effective?.reportedTotal === allowance;

  let followUpOn: PlainDate | null = null;
  if (termsAreCurrent && !exhausted && conflicts.length === 0 && !invalid && !attributions.ambiguous
    && !attributions.invalid && !attributions.pendingAdjustment) {
    if (!Number.isInteger(terms.postingWindowDays) || terms.postingWindowDays < 1 || terms.postingWindowDays > 366) {
      throw new Error("Invalid posting window");
    }
    for (const possible of attributions.possible) {
      const date = addDays(possible.transactionOn, terms.postingWindowDays);
      if (followUpOn === null || date < followUpOn) followUpOn = date;
    }
  }
  const explain = (decision: Decision, reason: Reason): ResyAssessment => ({
    ...result, decision, reason, explanation: explanations[reason],
    attention: attentionDecision(input, asOf, decision, reason, followUpOn),
  });

  if (invalid || attributions.invalid) return explain("UNKNOWN", "invalid_evidence");
  if (attributions.ambiguous) return explain("UNKNOWN", "uncertain_period");
  if (conflicts.length > 0) return explain("UNKNOWN", "usage_conflict");
  if (attributions.pendingAdjustment) return explain("UNKNOWN", "pending_adjustment");
  if (!active) return explain("SKIP", "period_inactive");
  if (!coverage || coverage.state !== "complete" || !wasObserved(coverage, asOf)
    || coverage.coveredThrough !== asOf) return explain("UNKNOWN", "coverage_incomplete");
  if (!effective || undated) return explain("UNKNOWN", "usage_missing");
  if (!confirmed) return explain("UNKNOWN", "usage_unconfirmed");
  if (exhausted) {
    result.supportedRemainder = "0";
    return explain("SKIP", "allowance_exhausted");
  }
  if (!termsAreCurrent) return explain("UNKNOWN", "terms_unverified");
  if (!enrollment || enrollment.state !== "active" || !wasObserved(enrollment, asOf)) {
    return explain("UNKNOWN", "enrollment_unconfirmed");
  }

  const remainder = subtractDecimals(allowance, effective.reportedTotal);
  const stale = isUsageReportStale({
    ...period,
    lastReportedOn: effective.observedOn,
    usageState: effective.reportedTotal === "0" ? "unused" : "partial",
  }, asOf);
  if (stale) return explain("UNKNOWN", "usage_stale");
  result.supportedRemainder = remainder;
  if (attributions.possible.length > 0) {
    const possibleTotal = attributions.possible.reduce((total, row) => addDecimals(total, row.amount), "0");
    result.conditionalRemainder = subtractDecimals(remainder, minimum(remainder, possibleTotal));
    return explain("WAIT", "credit_pending");
  }

  if (!purchase) return explain("SKIP", "no_purchase");
  if (!purchase.paymentKey.trim()) throw new Error("Plan requires a stable payment identity");
  if (attributions.attributedPayments.has(purchase.paymentKey)) return explain("SKIP", "purchase_attributed");
  if (!isPeriodDate(period, purchase.chargeOn) || purchase.chargeOn < asOf) return explain("UNKNOWN", "purchase_outside_period");
  const cost = normalizeMoney(purchase.cost);
  if (cost === "0") return explain("SKIP", "no_payment");
  if (terms.verifiedThrough === null || purchase.chargeOn > terms.verifiedThrough) return explain("UNKNOWN", "terms_unverified");

  if (purchase.channel === "other") return explain("SKIP", "purchase_ineligible");
  if (purchase.channel === "direct_tock") {
    if (terms.tockEligibleFrom === null) return explain("UNKNOWN", "terms_unverified");
    parsePlainDate(terms.tockEligibleFrom);
    if (purchase.chargeOn < terms.tockEligibleFrom) return explain("SKIP", "purchase_ineligible");
  }
  const { eligibility } = purchase;
  if (!eligibility || !wasObserved(eligibility, asOf) || eligibility.forChargeOn !== purchase.chargeOn
    || eligibility.state === "unknown") return explain("UNKNOWN", "eligibility_unconfirmed");
  if (eligibility.state === "ineligible") return explain("SKIP", "purchase_ineligible");

  result.conditionalCredit = minimum(remainder, cost);
  result.conditionalNetCost = subtractDecimals(cost, result.conditionalCredit);
  if (purchase.comparison) {
    if (purchase.comparison.originalCost === null) return explain("UNKNOWN", "comparison_unknown");
    if (compareDecimals(result.conditionalNetCost, normalizeMoney(purchase.comparison.originalCost)) > 0) {
      return explain("SKIP", "replacement_costs_more");
    }
  }
  return purchase.alreadyPlanned
    ? explain("ACT", "planned_eligible_purchase")
    : explain("SKIP", "purchase_unplanned");
}

/** Assess fictional normalized evidence. The result offers no delivery, booking or persistence. */
export function assessResyPurchase(input: ResyAssessmentInput): ResyAssessment {
  const result: ResyAssessment = {
    decision: "UNKNOWN",
    reason: "invalid_evidence",
    explanation: explanations.invalid_evidence,
    assessedAt: null,
    asOf: null,
    period: input.period,
    currency: "USD",
    allowance: null,
    usage: null,
    conflicts: [],
    basis: {
      usage: null,
      terms: input.terms, coverage: input.coverage, enrollment: input.enrollment,
      eligibility: input.purchase?.eligibility ?? null,
    },
    supportedRemainder: null,
    conditionalRemainder: null,
    conditionalCredit: null,
    conditionalNetCost: null,
    attention: { spendingReminder: "suppress", unresolvedFollowUp: "none", followUpOn: null },
  };
  try {
    return assessPurchase(input, result, assessmentClock(input.now, input.period.timezone));
  } catch {
    return {
      ...result, supportedRemainder: null, conditionalRemainder: null, conditionalCredit: null, conditionalNetCost: null,
    };
  }
}
