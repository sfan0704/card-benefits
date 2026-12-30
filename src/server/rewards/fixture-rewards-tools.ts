import { assessResyPurchase, type ResyAssessment, type ResyAssessmentInput, type ResyPurchase } from "../../domain/benefits/assess-resy-purchase.ts";
import { normalizeInstant } from "../../domain/benefits/resy-evidence.ts";
import { evaluateUseSoonEvidence, rankUseSoonBenefitQueue } from "../../domain/use-soon/evidence.ts";
import type { UseSoonReason } from "../../domain/use-soon/prioritize.ts";

export interface FixtureRewardBenefit {
  /** One fixture reference per normalized shared cap and period. */
  periodId: string;
  benefitName: string;
  cardName: string;
  instructions: string;
  evidence: Omit<ResyAssessmentInput, "now" | "purchase">;
  purchases: readonly { id: string; plan: ResyPurchase }[];
}

export interface FixtureRewardsArguments {
  get_priorities: Record<string, never>;
  get_benefit: { periodId: string };
  assess_purchase: { periodId: string; purchaseId: string };
}

type ToolName = keyof FixtureRewardsArguments;
type ToolError = "unauthorized" | "unknown_tool" | "invalid_arguments" | "not_found";

export type FixtureRewardsResult =
  | { ok: false; error: ToolError }
  | { ok: true; tool: "get_priorities"; value: ReturnType<typeof getPriorities> }
  | { ok: true; tool: "get_benefit"; value: ReturnType<typeof benefitResult> }
  | { ok: true; tool: "assess_purchase"; value: ReturnType<typeof purchaseResult> };

const FIXTURE_REFERENCE = /^[a-z][a-z0-9-]{0,63}$/;
const ARGUMENT_NAMES = {
  get_priorities: [],
  get_benefit: ["periodId"],
  assess_purchase: ["periodId", "purchaseId"],
} as const satisfies { [Tool in ToolName]: readonly (keyof FixtureRewardsArguments[Tool])[] };

function readReferences(value: unknown, keys: readonly string[]): Record<string, string> | null {
  if (value === null || typeof value !== "object") return null;
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    if (Reflect.ownKeys(value).length !== keys.length) return null;

    const entries: [string, string][] = [];
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) return null;
      const reference: unknown = descriptor.value;
      if (typeof reference !== "string" || !FIXTURE_REFERENCE.test(reference)) return null;
      entries.push([key, reference]);
    }
    return Object.fromEntries(entries);
  } catch {
    return null;
  }
}

function observation(result: NonNullable<ResyAssessment["usage"]>) {
  const { reportedTotal, observedOn, recordedAt, provenance, confidence } = result;
  return { reportedTotal, observedOn, recordedAt, provenance, confidence };
}

function datedState<State extends string, Source extends string>(
  { state, source, observedOn }: { state: State; source: Source; observedOn: string },
) {
  return { state, source, observedOn };
}

function benefitResult(benefit: FixtureRewardBenefit, result: ResyAssessment) {
  const { startsOn, endsOn, timezone } = result.period;
  const { terms, coverage, enrollment, usage: usageBasis } = result.basis;
  return {
    periodId: benefit.periodId,
    benefitName: benefit.benefitName,
    cardName: benefit.cardName,
    startsOn, endsOn, timezone,
    assessedAt: result.assessedAt,
    asOf: result.asOf,
    currency: result.currency,
    allowance: result.allowance,
    supportedRemainder: result.supportedRemainder,
    conditionalRemainder: result.conditionalRemainder,
    reason: result.reason,
    explanation: result.reason === "no_purchase" ? benefit.instructions : result.explanation,
    usage: result.usage && observation(result.usage),
    conflicts: result.conflicts.map(observation),
    basis: {
      usage: usageBasis,
      terms: { state: terms.state, verifiedOn: terms.verifiedOn, verifiedThrough: terms.verifiedThrough },
      coverage: coverage && { ...datedState(coverage), coveredThrough: coverage.coveredThrough },
      enrollment: enrollment && datedState(enrollment),
    },
  };
}

function purchaseResult(benefit: FixtureRewardBenefit, result: ResyAssessment, plan: ResyPurchase) {
  const { chargeOn, channel, cost } = plan;
  const { eligibility } = result.basis;
  const { spendingReminder, unresolvedFollowUp, followUpOn } = result.attention;
  return {
    ...benefitResult(benefit, result),
    plan: { chargeOn, channel, cost },
    eligibility: eligibility && { ...datedState(eligibility), forChargeOn: eligibility.forChargeOn },
    decision: result.decision,
    conditionalCredit: result.conditionalCredit,
    conditionalNetCost: result.conditionalNetCost,
    attention: { spendingReminder, unresolvedFollowUp, followUpOn },
  };
}

function priorityGuidance(
  reason: UseSoonReason, result: ResyAssessment, supportedRemainder: string | null, instructions: string,
) {
  if (reason === "catalog_verification") {
    return { reason: "terms_unverified", explanation: "Review the current benefit terms before relying on this benefit." } as const;
  }
  if (reason === "enrollment_required") {
    return { reason: "enrollment_unconfirmed", explanation: "Confirm active enrollment before relying on this benefit." } as const;
  }
  if (result.reason !== "no_purchase") return { reason: result.reason, explanation: result.explanation };
  if (supportedRemainder === null) {
    return { reason: "manual_report_needed", explanation: "Confirm a current manual usage report for this period." } as const;
  }
  return { reason: "review_planned_purchase", explanation: instructions } as const;
}

function getPriorities(benefits: readonly FixtureRewardBenefit[], now: string) {
  const clock = new Date(now);
  const rows = new Map(benefits.flatMap((benefit) => {
    const result = assessResyPurchase({ ...benefit.evidence, now, purchase: null });
    if (result.reason === "allowance_exhausted") return [];
    const { terms, enrollment, usage } = result.basis;
    const report = result.usage;
    const evidence = evaluateUseSoonEvidence({
      ...result.period,
      usageState: report === null ? "unknown" : report.reportedTotal === "0" ? "unused" : "partial",
      usedAmount: report?.reportedTotal ?? null,
      remainingAmount: result.supportedRemainder,
      enrollmentRequired: true,
      enrollmentState: enrollment?.state === "active" && result.asOf !== null && enrollment.observedOn <= result.asOf
        ? "enrolled" : "unknown",
      catalogStatus: terms.state,
      catalogVerifiedOn: terms.verifiedOn,
      catalogNextVerificationOn: terms.verifiedThrough,
      lastReportedOn: report?.observedOn ?? null,
      lastReportedAt: report?.recordedAt ?? null,
      usageProvenance: usage === "user_reported" ? usage : null,
      usageConfidence: report?.confidence ?? null,
    }, clock);
    return [[benefit.periodId, { benefit, result, evidence }] as const];
  }));
  const ranked = rankUseSoonBenefitQueue([...rows.values()].map(({ benefit, result, evidence }) => ({
    id: benefit.periodId,
    title: benefit.benefitName,
    cardName: benefit.cardName,
    endsOn: result.period.endsOn,
    unit: "currency",
    currency: result.currency,
    evidence,
  })), now.slice(0, 10));
  const items = ranked.map(({ id, title, cardName, dueOn, reason }) => {
    const { benefit, result, evidence } = rows.get(id)!;
    const supportedRemainder = evidence.supportedRemaining;
    return {
      periodId: id, benefitName: title, cardName, asOf: result.asOf, lastEligibleOn: dueOn,
      currency: result.currency, supportedRemainder,
      conditionalRemainder: supportedRemainder === null ? null : result.conditionalRemainder,
      ...priorityGuidance(reason, result, supportedRemainder, benefit.instructions),
    };
  });
  return { assessedAt: now, items };
}

/** Trusted test composition supplies fixed fictional scopes and principals by object identity. */
export function createFixtureRewardsTools(now: string, scopes: ReadonlyMap<object, readonly FixtureRewardBenefit[]>) {
  const clock = normalizeInstant(now);
  const ownedBenefits = new Map<unknown, readonly FixtureRewardBenefit[]>();
  for (const [principal, benefits] of scopes) {
    if (new Set(benefits.map(({ periodId }) => periodId)).size !== benefits.length
      || benefits.some(({ purchases }) => new Set(purchases.map(({ id }) => id)).size !== purchases.length)) {
      throw new Error("Duplicate fixture reference");
    }
    ownedBenefits.set(principal, structuredClone(benefits));
  }

  return function call(principal: unknown, tool: unknown, args: unknown): FixtureRewardsResult {
    const benefits = ownedBenefits.get(principal);
    if (benefits === undefined) return { ok: false, error: "unauthorized" };
    if (tool !== "get_priorities" && tool !== "get_benefit" && tool !== "assess_purchase") {
      return { ok: false, error: "unknown_tool" };
    }
    const references = readReferences(args, ARGUMENT_NAMES[tool]);
    if (references === null) return { ok: false, error: "invalid_arguments" };
    if (tool === "get_priorities") return { ok: true, tool, value: getPriorities(benefits, clock) };

    const benefit = benefits.find(({ periodId }) => periodId === references.periodId);
    if (benefit === undefined) return { ok: false, error: "not_found" };
    const evidence = { ...benefit.evidence, now: clock };
    if (tool === "get_benefit") {
      return { ok: true, tool, value: benefitResult(benefit, assessResyPurchase({ ...evidence, purchase: null })) };
    }
    const purchase = benefit.purchases.find(({ id }) => id === references.purchaseId);
    if (purchase === undefined) return { ok: false, error: "not_found" };
    return { ok: true, tool, value: purchaseResult(benefit, assessResyPurchase({ ...evidence, purchase: purchase.plan }), purchase.plan) };
  };
}
