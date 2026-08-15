import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { rankBestCardRules, type BestCardRule } from "../../src/domain/best-card/rank.ts";

function rule(overrides: Partial<BestCardRule> & Pick<BestCardRule, "id" | "userCardId">): BestCardRule {
  return {
    cardName: "Example Card",
    ruleLabel: "Dining",
    multiplier: "3",
    rewardCurrency: "example_points",
    valuePerRewardUnit: "0.015",
    eligibility: "eligible",
    capStatus: "not_applicable",
    catalogStatus: "verified",
    sourceVerifiedOn: "2026-08-02",
    ...overrides,
  };
}

describe("catalog-only Best Card ranking", () => {
  it("ranks eligible owned cards by multiplier times the user's reward valuation", () => {
    const result = rankBestCardRules([
      rule({ id: "three-points", userCardId: "card-a", multiplier: "3", valuePerRewardUnit: "0.015" }),
      rule({ id: "four-points", userCardId: "card-b", multiplier: "4", valuePerRewardUnit: "0.01" }),
    ]);

    assert.equal(result.conclusion, "complete");
    assert.equal(result.recommendedUserCardId, "card-a");
    assert.deepEqual(
      result.candidates.map(({ userCardId, estimatedValuePerDollar }) => [userCardId, estimatedValuePerDollar]),
      [
        ["card-a", "0.045"],
        ["card-b", "0.04"],
      ],
    );
  });

  it("withholds a recommendation when valuation, eligibility, cap status, or catalog terms are unknown", () => {
    const result = rankBestCardRules([
      rule({ id: "known", userCardId: "card-known" }),
      rule({
        id: "unknown",
        userCardId: "card-unknown",
        valuePerRewardUnit: null,
        eligibility: "unknown",
        capStatus: "unknown",
        catalogStatus: "stale",
      }),
    ]);

    assert.equal(result.conclusion, "incomplete");
    assert.equal(result.recommendedUserCardId, null);
    assert.deepEqual(result.candidates[1]?.missingFacts, ["eligibility", "cap_status", "reward_valuation", "catalog_terms"]);
    assert.equal(result.candidates[1]?.estimatedValuePerDollar, null);
  });

  it("does not treat a missing cap status as unused capacity", () => {
    const result = rankBestCardRules([
      rule({ id: "cap-unknown", userCardId: "card-a", multiplier: "5", capStatus: "unknown" }),
    ]);

    assert.equal(result.conclusion, "incomplete");
    assert.equal(result.candidates[0]?.status, "uncertain");
    assert.deepEqual(result.candidates[0]?.missingFacts, ["cap_status"]);
  });

  it("keeps ineligible and user-reported cap-reached rules out of the recommendation", () => {
    const result = rankBestCardRules([
      rule({ id: "ineligible", userCardId: "card-a", eligibility: "ineligible" }),
      rule({ id: "capped", userCardId: "card-b", capStatus: "reached" }),
    ]);

    assert.equal(result.conclusion, "no_eligible_card");
    assert.equal(result.recommendedUserCardId, null);
    assert.deepEqual(
      result.candidates.map(({ status }) => status),
      ["unavailable", "unavailable"],
    );
  });

  it("preserves restrictions and source freshness for an explainable result", () => {
    const result = rankBestCardRules([
      rule({
        id: "portal",
        userCardId: "card-a",
        restrictionNote: "Requires booking through the issuer travel portal.",
        sourceVerifiedOn: "2026-07-15",
      }),
    ]);

    assert.equal(result.candidates[0]?.sourceVerifiedOn, "2026-07-15");
    assert.deepEqual(result.candidates[0]?.warnings, ["Requires booking through the issuer travel portal."]);
  });

  it("does not retain a merchant, purchase amount, or transaction record", () => {
    const result = rankBestCardRules([rule({ id: "dining", userCardId: "card-a" })]);
    const serialized = JSON.stringify(result);

    assert.equal(serialized.includes("merchant"), false);
    assert.equal(serialized.includes("transaction"), false);
    assert.equal(serialized.includes("purchase"), false);
  });

  it("rejects invalid rules rather than fabricating a score", () => {
    assert.throws(
      () => rankBestCardRules([rule({ id: "same", userCardId: "card-a" }), rule({ id: "same", userCardId: "card-b" })]),
      /Duplicate Best Card rule id/,
    );
    assert.throws(
      () => rankBestCardRules([rule({ id: "bad-multiplier", userCardId: "card-a", multiplier: "-1" })]),
      /negative multiplier/,
    );
    assert.throws(
      () => rankBestCardRules([rule({ id: "bad-value", userCardId: "card-a", valuePerRewardUnit: "-0.01" })]),
      /negative reward valuation/,
    );
    assert.throws(
      () =>
        rankBestCardRules([
          rule({ id: "dining", userCardId: "card-a" }),
          rule({ id: "fallback", userCardId: "card-a" }),
        ]),
      /one earning rule per owned card/,
    );
    assert.throws(
      () => rankBestCardRules([rule({ id: "bad-date", userCardId: "card-a", sourceVerifiedOn: "2026-02-30" })]),
      /invalid verification date/,
    );
  });

  it("returns no match without inventing a fallback card", () => {
    assert.deepEqual(rankBestCardRules([]), {
      candidates: [],
      conclusion: "no_matches",
      recommendedUserCardId: null,
    });
  });
});
