import { addDays, type PlainDate } from "../../domain/shared/plain-date.ts";
import type { DecimalString } from "../../domain/shared/decimal.ts";
import { evaluateUseSoonEvidence, sumReportedUsdRemainders } from "../../domain/use-soon/evidence.ts";
import { rankUseSoonActions, type RankedUseSoonAction, type UseSoonReason } from "../../domain/use-soon/prioritize.ts";
import { UseSoonError, type UseSoonBenefitSummary } from "../use-soon/use-soon-adapter.ts";

type UseSoonEvidence = ReturnType<typeof evaluateUseSoonEvidence>;

interface UseSoonBenefitItem {
  id: string;
  cardId: string;
  tone: "urgent" | "soon" | "setup" | "review";
  eyebrow: string;
  title: string;
  cardName: string;
  dueLabel: string | null;
  valueLabel: string;
  detail: string;
  reportLabel: string | null;
  actionLabel: "Review benefit terms" | "Update enrollment" | "Report usage";
  href: string;
  allowance: DecimalString;
  usedAmount: DecimalString | null;
}

interface UseSoonReportCheckIn {
  id: string;
  cardName: string;
  title: string;
  reportLabel: string;
  reportedTotal: DecimalString;
  reportedAt: string;
}

export interface UseSoonDashboardViewModel {
  asOf: PlainDate;
  reportedUsdSubtotal: DecimalString | null;
  nearestDeadline: PlainDate | null;
  attentionCount: number;
  items: readonly UseSoonBenefitItem[];
  staleReports: readonly UseSoonReportCheckIn[];
}

function formatDate(value: PlainDate): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

function formatAmount(amount: DecimalString, { unit, currency }: UseSoonBenefitSummary): string {
  const numericAmount = Number(amount);
  if (unit === "currency" && currency !== null && Number.isFinite(numericAmount)) {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(numericAmount);
  }
  return `${amount} ${unit === "currency" ? currency : unit}`;
}

function reasonFor({ currentTerms, needsEnrollment }: UseSoonEvidence): UseSoonReason {
  if (!currentTerms) return "catalog_verification";
  return needsEnrollment ? "enrollment_required" : "benefit_expiring";
}

function buildItem(benefit: UseSoonBenefitSummary, evidence: UseSoonEvidence, action: RankedUseSoonAction): UseSoonBenefitItem {
  const { currentTerms, needsEnrollment, staleReport, currentReport, supportedRemaining } = evidence;
  const canUseDeadline = supportedRemaining !== null;
  const item: UseSoonBenefitItem = {
    id: benefit.periodId,
    cardId: benefit.cardId,
    tone: "review",
    eyebrow: "Usage unknown",
    title: benefit.benefitName,
    cardName: action.cardName,
    dueLabel: null,
    valueLabel: `${currentTerms ? "Period allowance" : "Previously listed allowance"} ${formatAmount(benefit.allowance, benefit)}`,
    detail: "Report your cumulative usage for this period.",
    reportLabel: null,
    actionLabel: "Report usage",
    href: `/cards/${benefit.cardId}`,
    allowance: benefit.allowance,
    usedAmount: benefit.usedAmount,
  };

  if (benefit.usedAmount !== null) {
    const amount = formatAmount(benefit.usedAmount, benefit);
    if ((staleReport || currentReport) && benefit.lastReportedOn !== null) {
      const report = `You reported ${amount} used on ${formatDate(benefit.lastReportedOn)}.`;
      item.reportLabel = staleReport || !currentTerms ? `Past report. ${report}` : report;
    } else {
      item.reportLabel = `Stored usage total ${amount}. A current manual report is needed.`;
    }
  }

  if (!currentTerms) {
    item.eyebrow = "Catalog review needed";
    item.detail = "Catalog terms need review before you rely on this benefit.";
    item.actionLabel = "Review benefit terms";
    return item;
  }

  if (action.dueOn !== null) {
    const label = canUseDeadline ? "Use by" : "Period ends";
    item.dueLabel = `${label} ${formatDate(action.dueOn)}`;
  }
  if (needsEnrollment) {
    item.tone = "setup";
    item.eyebrow = benefit.enrollmentState === "unknown" ? "Enrollment status unknown" : "Enrollment needed";
    item.detail = benefit.enrollmentState === "unknown"
      ? "Confirm whether this benefit is enrolled before relying on it."
      : "This benefit requires enrollment before eligible use.";
    item.actionLabel = "Update enrollment";
  } else if (staleReport) {
    item.eyebrow = "Usage report out of date";
    item.detail = "Confirm or update your usage for this period.";
  } else if (supportedRemaining !== null) {
    item.tone = action.urgency === "today" ? "urgent" : action.urgency === "soon" ? "soon" : "review";
    item.eyebrow = action.daysRemaining === null
      ? "No fixed deadline"
      : action.daysRemaining === 0
        ? "Due today"
        : action.daysRemaining === 1 ? "1 day left" : `${action.daysRemaining} days left`;
    item.valueLabel = `${formatAmount(supportedRemaining, benefit)} remaining based on your report`;
    item.detail = benefit.instructions;
  }

  return item;
}

export function buildUseSoonDashboard(benefits: readonly UseSoonBenefitSummary[], now: Date): UseSoonDashboardViewModel {
  const asOf = now.toISOString().slice(0, 10);
  const byId = new Map(benefits.map((benefit) => [benefit.periodId, { benefit, evidence: evaluateUseSoonEvidence(benefit, now) }]));
  if (byId.size !== benefits.length) throw new UseSoonError();

  const active = [...byId.values()].filter(({ evidence }) => evidence.active);
  const ranked = rankUseSoonActions(active.map(({ benefit, evidence }) => ({
    id: benefit.periodId,
    reason: reasonFor(evidence),
    title: benefit.benefitName,
    cardName: benefit.nickname === null
      ? `${benefit.issuerName} ${benefit.productName}`
      : `${benefit.nickname} · ${benefit.issuerName} ${benefit.productName}`,
    benefitName: benefit.benefitName,
    asOf: evidence.asOf,
    dueOn: evidence.currentTerms && benefit.endsOn !== null ? addDays(benefit.endsOn, -1) : null,
    estimatedValue: benefit.unit === "currency" && benefit.currency === "USD" ? evidence.supportedRemaining : null,
  })), asOf);

  // Catalog review blocks enrollment and expiry guidance for this queue.
  const ordered = ranked.filter(({ reason }) => reason === "catalog_verification")
    .concat(ranked.filter(({ reason }) => reason !== "catalog_verification"));
  const items: UseSoonBenefitItem[] = [];
  const staleReports: UseSoonReportCheckIn[] = [];
  const deadlines: PlainDate[] = [];
  for (const action of ordered) {
    const row = byId.get(action.id);
    if (row === undefined) throw new UseSoonError();
    const { benefit, evidence } = row;
    const item = buildItem(benefit, evidence, action);
    items.push(item);
    if (evidence.supportedRemaining !== null && action.dueOn !== null) deadlines.push(action.dueOn);
    if (evidence.staleReport && benefit.usedAmount !== null && benefit.lastReportedAt !== null && item.reportLabel !== null) {
      staleReports.push({
        id: item.id,
        cardName: item.cardName,
        title: item.title,
        reportLabel: item.reportLabel,
        reportedTotal: benefit.usedAmount,
        reportedAt: benefit.lastReportedAt,
      });
    }
  }

  return {
    asOf,
    reportedUsdSubtotal: sumReportedUsdRemainders(active.map(({ benefit, evidence }) => ({
      unit: benefit.unit,
      currency: benefit.currency,
      supportedRemaining: evidence.supportedRemaining,
    }))),
    nearestDeadline: deadlines.sort()[0] ?? null,
    attentionCount: items.length,
    items,
    staleReports,
  };
}
