import { addDecimals, compareDecimals, normalizeDecimal, subtractDecimals, type DecimalString } from "../shared/decimal.ts";
import { parsePlainDate, type PlainDate } from "../shared/plain-date.ts";
import type { FixedBenefitPeriod } from "./periods.ts";
import { resolveUsageObservations, type UsageObservation } from "./usage-provenance.ts";

export type ResyUsageReport = Omit<UsageObservation, "observedOn"> & { observedOn: PlainDate | null };

interface AttributionBase {
  /** Stable economic payment identity, including its deposit or final-bill representation. */
  paymentKey: string;
  amount: DecimalString;
  observedOn: PlainDate;
  recordedAt: string;
  assignment:
    | { kind: "assigned"; transactionOn: PlainDate }
    | { kind: "ambiguous"; affectedPeriodStarts: readonly PlainDate[] };
}

export type ResyAttribution = AttributionBase & (
  | { kind: "possible" | "credit" | "refund" | "removed_match"; provenance: "transaction_inferred" }
  | { kind: "reversal"; provenance: "issuer_reported" }
);

export interface ResyEvidenceClock {
  now: string;
  asOf: PlainDate;
  formatLocalDate: (now: string) => PlainDate;
}

// Accept explicit offsets, then compare equivalent instants in their normalized UTC form.
export function normalizeInstant(value: string): string {
  const timestamp = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!timestamp?.[1]) throw new Error("An explicit evidence timestamp is required");
  parsePlainDate(timestamp[1]);
  return new Date(value).toISOString();
}

export function normalizeMoney(value: DecimalString): DecimalString {
  const amount = normalizeDecimal(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) throw new Error("Invalid USD amount");
  return amount;
}

export function isPeriodDate(period: FixedBenefitPeriod, date: PlainDate): boolean {
  parsePlainDate(date);
  return period.startsOn <= date && (period.endsOn === null || date < period.endsOn);
}

function normalizeRecordedAt(clock: ResyEvidenceClock, observedOn: PlainDate, recordedAt: string): string {
  parsePlainDate(observedOn);
  const instant = normalizeInstant(recordedAt);
  if (instant > clock.now || observedOn > clock.formatLocalDate(instant)) {
    throw new Error("Evidence cannot be observed after it was recorded or recorded in the future");
  }
  return instant;
}

function compareObservations(a: UsageObservation, b: UsageObservation): number {
  return b.recordedAt.localeCompare(a.recordedAt)
    || b.observedOn.localeCompare(a.observedOn)
    || compareDecimals(a.reportedTotal, b.reportedTotal)
    || a.confidence.localeCompare(b.confidence)
    || a.provenance.localeCompare(b.provenance);
}

export function resolveResyReports(
  reports: readonly ResyUsageReport[],
  attributedReport: UsageObservation | null,
  period: FixedBenefitPeriod,
  allowance: DecimalString,
  clock: ResyEvidenceClock,
) {
  const normalized: UsageObservation[] = attributedReport === null ? [] : [attributedReport];
  const undatedRecords = new Map<UsageObservation["provenance"], string>();
  let invalid = false;
  for (const report of reports) {
    try {
      const reportedTotal = normalizeMoney(report.reportedTotal);
      if (compareDecimals(reportedTotal, allowance) > 0) throw new Error("Report exceeds the shared allowance");
      if (report.observedOn === null) {
        const recordedAt = normalizeInstant(report.recordedAt);
        if (recordedAt > clock.now) throw new Error("Evidence cannot be recorded in the future");
        const previous = undatedRecords.get(report.provenance);
        if (previous === undefined || recordedAt > previous) undatedRecords.set(report.provenance, recordedAt);
        continue;
      }
      if (report.observedOn < period.startsOn) {
        throw new Error("Report is outside the normalized period or allowance");
      }
      const recordedAt = normalizeRecordedAt(clock, report.observedOn, report.recordedAt);
      normalized.push({
        reportedTotal, recordedAt, observedOn: report.observedOn, provenance: report.provenance, confidence: report.confidence,
      });
    } catch {
      invalid = true;
    }
  }

  normalized.sort(compareObservations);
  const latest = resolveUsageObservations(normalized);
  const selected = new Map<UsageObservation["provenance"], UsageObservation>();
  const conflicts = new Set(latest.conflicting);
  for (const report of normalized) {
    const previous = selected.get(report.provenance);
    if (!previous) {
      selected.set(report.provenance, report);
      continue;
    }
    if (report.recordedAt === previous.recordedAt && (
      report.reportedTotal !== previous.reportedTotal || report.observedOn !== previous.observedOn
      || report.confidence !== previous.confidence
    )) {
      conflicts.add(report);
    }
  }

  // Attributed credits are independently derived from a complete payment snapshot.
  // Preserve a disagreement even when a later inferred report would otherwise hide it.
  if (attributedReport && latest.effective) {
    const inferred = selected.get("transaction_inferred");
    if (attributedReport.reportedTotal !== latest.effective.reportedTotal) conflicts.add(attributedReport);
    if (inferred && inferred.reportedTotal !== attributedReport.reportedTotal) {
      conflicts.add(inferred === latest.effective ? attributedReport : inferred);
    }
  }

  const distinctConflicts = new Map([...conflicts].sort(compareObservations).map((report) => {
    const { provenance, recordedAt, observedOn, reportedTotal, confidence } = report;
    return [JSON.stringify([provenance, recordedAt, observedOn, reportedTotal, confidence]), report];
  }));
  const undated = [...undatedRecords].some(([source, recordedAt]) => {
    const dated = selected.get(source);
    return dated === undefined || recordedAt >= dated.recordedAt;
  });
  return { effective: latest.effective, conflicts: [...distinctConflicts.values()], undated, invalid };
}

type AssignedAttribution = Omit<ResyAttribution, "assignment"> & { transactionOn: PlainDate };

interface ResolvedAttributions {
  report: UsageObservation | null;
  possible: readonly AssignedAttribution[];
  attributedPayments: ReadonlySet<string>;
  ambiguous: boolean;
  invalid: boolean;
  pendingAdjustment: boolean;
}

export function resolveResyAttributions(
  attributions: readonly ResyAttribution[],
  period: FixedBenefitPeriod,
  allowance: DecimalString,
  clock: ResyEvidenceClock,
): ResolvedAttributions {
  const attributedPayments = new Set<string>();
  const payments = new Map<string, Map<ResyAttribution["kind"], AssignedAttribution>>();
  const assignedDates = new Map<string, Set<PlainDate>>();
  const ambiguousPayments: { paymentKey: string; recordedAt: string; kind: ResyAttribution["kind"] }[] = [];
  const assignedCredits = new Map<string, string>();
  let ambiguous = false;
  let invalid = false;
  for (const row of attributions) {
    try {
      const amount = normalizeMoney(row.amount);
      const recordedAt = normalizeRecordedAt(clock, row.observedOn, row.recordedAt);
      if (!row.paymentKey.trim() || amount === "0") throw new Error("Attribution requires a payment and positive amount");
      if (row.assignment.kind === "ambiguous") {
        const starts = new Set(row.assignment.affectedPeriodStarts);
        starts.forEach(parsePlainDate);
        if (starts.size < 2) throw new Error("Ambiguous attribution requires distinct possible periods");
        if (starts.has(period.startsOn)) {
          ambiguousPayments.push({ paymentKey: row.paymentKey, recordedAt, kind: row.kind });
        }
        continue;
      }

      const { transactionOn } = row.assignment;
      const belongsToPeriod = isPeriodDate(period, transactionOn);
      if (transactionOn > row.observedOn) throw new Error("Payment cannot be observed before the transaction");
      const dates = assignedDates.get(row.paymentKey) ?? new Set<PlainDate>();
      dates.add(transactionOn);
      assignedDates.set(row.paymentKey, dates);
      if (row.kind === "credit") {
        const firstRecordedAt = assignedCredits.get(row.paymentKey);
        if (firstRecordedAt === undefined || recordedAt < firstRecordedAt) assignedCredits.set(row.paymentKey, recordedAt);
      }
      if (!belongsToPeriod) continue;
      const facts = payments.get(row.paymentKey) ?? new Map();
      payments.set(row.paymentKey, facts);
      const existing = facts.get(row.kind);
      if (existing && (existing.amount !== amount || existing.transactionOn !== transactionOn)) {
        throw new Error("Inconsistent replay of a payment attribution");
      }
      if (!existing || recordedAt < existing.recordedAt
        || (recordedAt === existing.recordedAt && row.observedOn < existing.observedOn)) {
        facts.set(row.kind, {
          amount, recordedAt, transactionOn, kind: row.kind, paymentKey: row.paymentKey,
          observedOn: row.observedOn, provenance: row.provenance,
        });
      }
    } catch {
      invalid = true;
    }
  }

  // An explicit assignment on a later matched credit settles an earlier possible assignment.
  ambiguous = ambiguousPayments.some(({ paymentKey, recordedAt, kind }) => {
    const matchedAt = assignedCredits.get(paymentKey);
    return kind !== "possible" || matchedAt === undefined || matchedAt <= recordedAt || assignedDates.get(paymentKey)?.size !== 1;
  });
  const possible: AssignedAttribution[] = [];
  let used: DecimalString = "0";
  let latest: AssignedAttribution | undefined;
  let pendingAdjustment = false;
  for (const [paymentKey, facts] of payments) {
    if ((assignedDates.get(paymentKey)?.size ?? 0) > 1) ambiguous = true;
    const estimate = facts.get("possible");
    const credit = facts.get("credit");
    const reversal = facts.get("reversal");
    if (reversal && (
      !credit || reversal.provenance !== "issuer_reported" || compareDecimals(reversal.amount, credit.amount) > 0
      || reversal.transactionOn !== credit.transactionOn || reversal.recordedAt < credit.recordedAt
    )) invalid = true;
    if (!reversal && (facts.has("refund") || facts.has("removed_match"))) pendingAdjustment = true;
    if (!credit) {
      if (estimate) possible.push(estimate);
      continue;
    }
    attributedPayments.add(paymentKey);
    used = addDecimals(used, credit.amount);
    const lastEffect = reversal ?? credit;
    if (reversal) used = subtractDecimals(used, reversal.amount);
    if (!latest || lastEffect.recordedAt > latest.recordedAt
      || (lastEffect.recordedAt === latest.recordedAt && lastEffect.observedOn > latest.observedOn)) latest = lastEffect;
  }
  if (compareDecimals(used, allowance) > 0) invalid = true;
  const report: UsageObservation | null = latest && !invalid && !ambiguous
    ? { reportedTotal: used, observedOn: latest.observedOn, recordedAt: latest.recordedAt, provenance: "transaction_inferred", confidence: "high" }
    : null;
  return { report, possible, attributedPayments, ambiguous, invalid, pendingAdjustment };
}
