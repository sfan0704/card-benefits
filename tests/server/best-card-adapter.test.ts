import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  BestCardAdapterError,
  getCurrentUserBestCardRanking,
  normalizeBestCardQuery,
} from "../../src/server/best-card/best-card-adapter.ts";

const CARD_ID = "a1111111-1111-4111-8111-111111111111";

function ruleRow(overrides: Record<string, unknown> = {}) {
  return {
    rule_id: "7d4a502d-df36-4ff0-8837-c928c70598d8",
    user_card_id: CARD_ID,
    card_name: "Travel card",
    rule_label: "Eligible flights booked directly or through American Express Travel",
    multiplier: "5.00",
    reward_currency: "membership_rewards_points",
    value_per_reward_unit: "0.01",
    eligibility: "eligible",
    cap_status: "available",
    catalog_status: "verified",
    restriction_note: "Terms and exclusions apply.",
    source_verified_on: "2026-08-16",
    source_title: "U.S. Consumer Platinum Card Fact Sheet",
    source_url: "https://www.americanexpress.com/example.pdf",
    ...overrides,
  };
}

function fakeClient(
  handler: (name: string, args: Record<string, unknown> | undefined) => Promise<{ data: unknown; error: unknown }>,
): SupabaseClient {
  return {
    schema(schemaName: string) {
      assert.equal(schemaName, "app");
      return { rpc: handler };
    },
  } as unknown as SupabaseClient;
}

describe("owner-scoped Best Card adapter", () => {
  it("normalizes only a category, point valuation, and cap status", () => {
    assert.deepEqual(normalizeBestCardQuery({
      category: "eligible_flights",
      valuePerRewardUnit: "0.010",
      capStatus: "available",
    }), {
      category: "eligible_flights",
      valuePerRewardUnit: "0.01",
      capStatus: "available",
    });
    assert.deepEqual(normalizeBestCardQuery({
      category: "prepaid_amex_travel_hotels",
      valuePerRewardUnit: "",
      capStatus: "",
    }), {
      category: "prepaid_amex_travel_hotels",
      valuePerRewardUnit: null,
      capStatus: "unknown",
    });
  });

  it("ranks strict owner-derived evidence without an owner or purchase input", async () => {
    let observed: { name: string; args: Record<string, unknown> | undefined } | undefined;
    const client = fakeClient(async (name, args) => {
      observed = { name, args };
      return { data: [ruleRow()], error: null };
    });

    const ranking = await getCurrentUserBestCardRanking(client, {
      category: "eligible_flights",
      valuePerRewardUnit: "0.01",
      capStatus: "available",
    });

    assert.equal(ranking.conclusion, "complete");
    assert.equal(ranking.recommendedUserCardId, CARD_ID);
    assert.equal(ranking.candidates[0]?.estimatedValuePerDollar, "0.05");
    assert.deepEqual(observed, {
      name: "list_current_user_best_card_rules",
      args: {
        input_category: "eligible_flights",
        input_value_per_reward_unit: "0.01",
        input_cap_status: "available",
      },
    });
    const serialized = JSON.stringify(observed);
    for (const prohibited of ["owner", "merchant", "purchase", "transaction", "balance", "receipt"]) {
      assert.equal(serialized.includes(prohibited), false);
    }
  });

  it("withholds guidance for missing catalog evidence", async () => {
    const client = fakeClient(async () => ({
      data: [ruleRow({
        rule_id: `${CARD_ID}:missing:eligible_flights`,
        rule_label: "No reviewed earning rule for this card and category",
        multiplier: 0,
        reward_currency: "unknown",
        value_per_reward_unit: null,
        eligibility: "unknown",
        cap_status: "unknown",
        catalog_status: "disputed",
        restriction_note: "This card has no reviewed earning rule for the selected category.",
        source_verified_on: null,
        source_title: null,
        source_url: null,
      })],
      error: null,
    }));

    const ranking = await getCurrentUserBestCardRanking(client, {
      category: "eligible_flights",
      valuePerRewardUnit: "0.01",
      capStatus: "available",
    });
    assert.equal(ranking.conclusion, "incomplete");
    assert.equal(ranking.recommendedUserCardId, null);
    assert.deepEqual(ranking.candidates[0]?.missingFacts, ["eligibility", "cap_status", "reward_valuation", "catalog_terms"]);
  });

  it("rejects invalid query values, malformed rows, and RPC failures", async () => {
    for (const input of [
      { category: "dining", valuePerRewardUnit: "0.01", capStatus: "available" },
      { category: "eligible_flights", valuePerRewardUnit: "-1", capStatus: "available" },
      { category: "eligible_flights", valuePerRewardUnit: "0.01", capStatus: "assumed" },
    ]) {
      assert.throws(
        () => normalizeBestCardQuery(input),
        (error: unknown) => error instanceof BestCardAdapterError && error.code === "INVALID_INPUT",
      );
    }

    const malformed = fakeClient(async () => ({ data: [ruleRow({ source_url: "http://unsafe.example" })], error: null }));
    await assert.rejects(
      getCurrentUserBestCardRanking(malformed, {
        category: "eligible_flights",
        valuePerRewardUnit: "0.01",
        capStatus: "available",
      }),
      (error: unknown) => error instanceof BestCardAdapterError && error.code === "LIST_FAILED",
    );

    const failed = fakeClient(async () => ({ data: null, error: { message: "redacted" } }));
    await assert.rejects(
      getCurrentUserBestCardRanking(failed, {
        category: "eligible_flights",
        valuePerRewardUnit: "0.01",
        capStatus: "available",
      }),
      (error: unknown) => error instanceof BestCardAdapterError && error.code === "LIST_FAILED",
    );
  });
});
