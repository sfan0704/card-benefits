import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  downgradeCurrentUserCardInTracker,
  getCurrentUserCardProductChange,
  listCurrentUserDowngradeTargets,
  normalizeTrackerDowngradeInput,
  ProductChangeError,
} from "../../src/server/lifecycle/product-change-adapter.ts";

const CARD_ID = "a1111111-1111-4111-8111-111111111111";
const TARGET_ID = "b2222222-2222-4222-8222-222222222222";
const VERSION_ID = "c3333333-3333-4333-8333-333333333333";
const REVIEW_ID = "d4444444-4444-4444-8444-444444444444";
const EVENT_ID = "e5555555-5555-4555-8555-555555555555";
const SUCCESSOR_ID = "f6666666-6666-4666-8666-666666666666";
const FROM_VERSION_ID = "a7777777-7777-4777-8777-777777777777";

function fakeClient(
  handler: (name: string, args: Record<string, unknown> | undefined) => Promise<{ data: unknown; error: unknown }>,
): SupabaseClient {
  return {
    schema(schemaName: string) {
      assert.equal(schemaName, "app");
      return { rpc: (name: string, args?: Record<string, unknown>) => handler(name, args) };
    },
  } as unknown as SupabaseClient;
}

const activeState = {
  lifecycle_status: "active",
  local_today: "2026-08-22",
  safety_ready: true,
  latest_annual_review_id: REVIEW_ID,
  latest_annual_review_on: "2026-08-21",
  product_change_event_id: null,
  changed_on: null,
  from_card_product_version_id: null,
  to_card_product_version_id: null,
  successor_user_card_id: null,
  successor_issuer_name: null,
  successor_product_name: null,
  successor_network: null,
};

describe("catalog-backed tracker downgrade adapter", () => {
  it("normalizes only a target id, effective date, and exact tracker confirmation", () => {
    assert.deepEqual(normalizeTrackerDowngradeInput({
      targetCardProductId: TARGET_ID,
      changedOn: "2026-08-22",
      confirmation: "DOWNGRADE IN TRACKER",
    }), {
      targetCardProductId: TARGET_ID,
      changedOn: "2026-08-22",
      confirmation: "DOWNGRADE IN TRACKER",
    });

    for (const input of [
      { targetCardProductId: "bad", changedOn: "2026-08-22", confirmation: "DOWNGRADE IN TRACKER" },
      { targetCardProductId: TARGET_ID, changedOn: "2026-02-31", confirmation: "DOWNGRADE IN TRACKER" },
      { targetCardProductId: TARGET_ID, changedOn: "2026-08-22", confirmation: "DOWNGRADE" },
    ]) {
      assert.throws(
        () => normalizeTrackerDowngradeInput(input),
        (error: unknown) => error instanceof ProductChangeError && error.code === "INVALID_INPUT",
      );
    }
  });

  it("parses explicit active safety state and reviewed target evidence", async () => {
    const client = fakeClient(async (name, args) => {
      assert.deepEqual(args, { input_card_id: CARD_ID });
      if (name === "get_current_user_card_product_change") return { data: [activeState], error: null };
      assert.equal(name, "list_current_user_downgrade_targets");
      return {
        data: [{
          card_product_id: TARGET_ID,
          card_product_version_id: VERSION_ID,
          issuer_name: "American Express",
          product_name: "Green Card",
          network: "American Express",
          annual_fee: "150.00",
          currency: "USD",
          catalog_status: "verified",
        }],
        error: null,
      };
    });

    assert.deepEqual(await getCurrentUserCardProductChange(client, CARD_ID), {
      lifecycleStatus: "active",
      localToday: "2026-08-22",
      safetyReady: true,
      latestAnnualReviewId: REVIEW_ID,
      latestAnnualReviewOn: "2026-08-21",
      change: null,
    });
    assert.deepEqual(await listCurrentUserDowngradeTargets(client, CARD_ID), [{
      cardProductId: TARGET_ID,
      cardProductVersionId: VERSION_ID,
      issuerName: "American Express",
      productName: "Green Card",
      network: "American Express",
      annualFee: "150",
      currency: "USD",
      catalogStatus: "verified",
    }]);
  });

  it("parses immutable historical-to-successor lineage", async () => {
    const client = fakeClient(async () => ({
      data: [{
        ...activeState,
        lifecycle_status: "downgraded",
        safety_ready: false,
        product_change_event_id: EVENT_ID,
        changed_on: "2026-08-22",
        from_card_product_version_id: FROM_VERSION_ID,
        to_card_product_version_id: VERSION_ID,
        successor_user_card_id: SUCCESSOR_ID,
        successor_issuer_name: "American Express",
        successor_product_name: "Green Card",
        successor_network: "American Express",
      }],
      error: null,
    }));

    const summary = await getCurrentUserCardProductChange(client, CARD_ID);
    assert.equal(summary.lifecycleStatus, "downgraded");
    assert.deepEqual(summary.change, {
      productChangeEventId: EVENT_ID,
      changedOn: "2026-08-22",
      fromCardProductVersionId: FROM_VERSION_ID,
      toCardProductVersionId: VERSION_ID,
      successorUserCardId: SUCCESSOR_ID,
      successorIssuerName: "American Express",
      successorProductName: "Green Card",
      successorNetwork: "American Express",
    });
  });

  it("sends no owner, fee, currency, catalog version, or issuer-action input", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = [];
    const client = fakeClient(async (name, args) => {
      calls.push({ name, args });
      return { data: SUCCESSOR_ID, error: null };
    });
    assert.equal(await downgradeCurrentUserCardInTracker(client, CARD_ID, {
      targetCardProductId: TARGET_ID,
      changedOn: "2026-08-22",
      confirmation: "DOWNGRADE IN TRACKER",
    }), SUCCESSOR_ID);
    assert.deepEqual(calls, [{
      name: "downgrade_current_user_card_in_tracker",
      args: {
        input_card_id: CARD_ID,
        input_target_card_product_id: TARGET_ID,
        input_changed_on: "2026-08-22",
        input_confirmation: "DOWNGRADE IN TRACKER",
      },
    }]);
    for (const prohibited of ["owner", "fee", "currency", "version", "issuer", "transaction", "purchase", "balance"]) {
      assert.equal(Object.keys(calls[0]?.args ?? {}).some((key) => key.includes(prohibited)), false);
    }
  });

  it("fails closed for malformed lineage, target money, ids, and RPC results", async () => {
    const malformedState = fakeClient(async () => ({
      data: [{ ...activeState, lifecycle_status: "downgraded", product_change_event_id: EVENT_ID }],
      error: null,
    }));
    await assert.rejects(
      getCurrentUserCardProductChange(malformedState, CARD_ID),
      (error: unknown) => error instanceof ProductChangeError && error.code === "LIST_FAILED",
    );

    const malformedTarget = fakeClient(async () => ({
      data: [{
        card_product_id: TARGET_ID,
        card_product_version_id: VERSION_ID,
        issuer_name: "Issuer",
        product_name: "Product",
        network: null,
        annual_fee: "-1",
        currency: "USD",
        catalog_status: "verified",
      }],
      error: null,
    }));
    await assert.rejects(
      listCurrentUserDowngradeTargets(malformedTarget, CARD_ID),
      (error: unknown) => error instanceof ProductChangeError && error.code === "LIST_FAILED",
    );
    await assert.rejects(
      getCurrentUserCardProductChange(malformedState, "bad-id"),
      (error: unknown) => error instanceof ProductChangeError && error.code === "INVALID_INPUT",
    );

    const failed = fakeClient(async () => ({ data: "bad-id", error: null }));
    await assert.rejects(
      downgradeCurrentUserCardInTracker(failed, CARD_ID, {
        targetCardProductId: TARGET_ID,
        changedOn: "2026-08-22",
        confirmation: "DOWNGRADE IN TRACKER",
      }),
      (error: unknown) => error instanceof ProductChangeError && error.code === "UPDATE_FAILED",
    );
  });
});
