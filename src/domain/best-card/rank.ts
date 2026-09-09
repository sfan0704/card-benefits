import {
  compareDecimals,
  isNonNegativeDecimal,
  multiplyDecimals,
  normalizeDecimal,
  type DecimalString,
} from "../shared/decimal.ts";
import { parsePlainDate } from "../shared/plain-date.ts";

export type RuleEligibility = "eligible" | "ineligible" | "unknown";
export type RuleCapStatus = "not_applicable" | "available" | "reached" | "unknown";
export type CatalogRuleStatus = "verified" | "stale" | "disputed";
export type BestCardCandidateStatus = "rankable" | "uncertain" | "unavailable";

export interface BestCardRule {
  id: string;
  userCardId: string;
  cardName: string;
  ruleLabel: string;
  multiplier: DecimalString;
  rewardCurrency: string;
  valuePerRewardUnit: DecimalString | null;
  eligibility: RuleEligibility;
  capStatus: RuleCapStatus;
  catalogStatus: CatalogRuleStatus;
  restrictionNote?: string;
  sourceVerifiedOn: string;
  sourceTitle?: string;
  sourceUrl?: string;
}

export type MissingBestCardFact = "reward_valuation" | "eligibility" | "cap_status" | "catalog_terms";

export interface RankedBestCardCandidate extends BestCardRule {
  multiplier: DecimalString;
  valuePerRewardUnit: DecimalString | null;
  estimatedValuePerDollar: DecimalString | null;
  status: BestCardCandidateStatus;
  missingFacts: MissingBestCardFact[];
  warnings: string[];
}

export interface BestCardRanking {
  candidates: RankedBestCardCandidate[];
  conclusion: "complete" | "incomplete" | "no_matches" | "no_eligible_card";
  recommendedUserCardId: string | null;
}

const STATUS_PRIORITY: Record<BestCardCandidateStatus, number> = {
  rankable: 1,
  uncertain: 2,
  unavailable: 3,
};

function evaluateRule(rule: BestCardRule): RankedBestCardCandidate {
  if (!rule.id.trim() || !rule.userCardId.trim()) throw new Error("Best Card rules require stable ids");
  if (!rule.cardName.trim() || !rule.ruleLabel.trim() || !rule.rewardCurrency.trim()) {
    throw new Error(`Best Card rule ${rule.id} is missing a label`);
  }
  try {
    parsePlainDate(rule.sourceVerifiedOn);
  } catch {
    throw new Error(`Best Card rule ${rule.id} has an invalid verification date`);
  }

  const multiplier = normalizeDecimal(rule.multiplier);
  if (!isNonNegativeDecimal(multiplier)) throw new Error(`Best Card rule ${rule.id} has a negative multiplier`);
  const valuePerRewardUnit = rule.valuePerRewardUnit === null ? null : normalizeDecimal(rule.valuePerRewardUnit);
  if (valuePerRewardUnit !== null && !isNonNegativeDecimal(valuePerRewardUnit)) {
    throw new Error(`Best Card rule ${rule.id} has a negative reward valuation`);
  }

  const missingFacts: MissingBestCardFact[] = [];
  const warnings: string[] = [];

  if (rule.eligibility === "ineligible") warnings.push("The catalog rule is not eligible for this situation.");
  if (rule.capStatus === "reached") warnings.push("The user reported that the earning cap was reached.");

  if (rule.eligibility === "unknown") missingFacts.push("eligibility");
  if (rule.capStatus === "unknown") missingFacts.push("cap_status");
  if (valuePerRewardUnit === null) missingFacts.push("reward_valuation");
  if (rule.catalogStatus !== "verified") {
    missingFacts.push("catalog_terms");
    warnings.push(
      rule.catalogStatus === "stale"
        ? "The catalog rule needs fresh issuer verification."
        : "Issuer evidence for this catalog rule is disputed.",
    );
  }
  if (rule.restrictionNote?.trim()) warnings.push(rule.restrictionNote.trim());

  const unavailable = rule.eligibility === "ineligible" || rule.capStatus === "reached";
  const status: BestCardCandidateStatus = unavailable
    ? "unavailable"
    : missingFacts.length > 0
      ? "uncertain"
      : "rankable";

  return {
    ...rule,
    multiplier,
    valuePerRewardUnit,
    estimatedValuePerDollar:
      status === "rankable" && valuePerRewardUnit !== null ? multiplyDecimals(multiplier, valuePerRewardUnit) : null,
    status,
    missingFacts,
    warnings,
  };
}

export function rankBestCardRules(rules: readonly BestCardRule[]): BestCardRanking {
  const ids = new Set<string>();
  const userCardIds = new Set<string>();
  const candidates = rules.map((rule) => {
    if (ids.has(rule.id)) throw new Error(`Duplicate Best Card rule id: ${rule.id}`);
    ids.add(rule.id);
    if (userCardIds.has(rule.userCardId)) {
      throw new Error(`Best Card query must resolve to one earning rule per owned card: ${rule.userCardId}`);
    }
    userCardIds.add(rule.userCardId);
    return evaluateRule(rule);
  });

  candidates.sort((a, b) => {
    const byStatus = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    if (byStatus !== 0) return byStatus;

    if (a.estimatedValuePerDollar !== null && b.estimatedValuePerDollar !== null) {
      const byValue = -compareDecimals(a.estimatedValuePerDollar, b.estimatedValuePerDollar);
      if (byValue !== 0) return byValue;
    }

    const byMultiplier = -compareDecimals(a.multiplier, b.multiplier);
    if (byMultiplier !== 0) return byMultiplier;
    const byCard = a.cardName.localeCompare(b.cardName);
    if (byCard !== 0) return byCard;
    return a.id.localeCompare(b.id);
  });

  if (candidates.length === 0) {
    return { candidates, conclusion: "no_matches", recommendedUserCardId: null };
  }
  if (candidates.some(({ status }) => status === "uncertain")) {
    return { candidates, conclusion: "incomplete", recommendedUserCardId: null };
  }
  const firstRankable = candidates.find(({ status }) => status === "rankable");
  if (!firstRankable) {
    return { candidates, conclusion: "no_eligible_card", recommendedUserCardId: null };
  }
  return { candidates, conclusion: "complete", recommendedUserCardId: firstRankable.userCardId };
}
