import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  closeCurrentUserCardInTracker,
  getCurrentUserCardLifecycleOutcomes,
  LifecycleOutcomeError,
  normalizeRetentionOfferInput,
  normalizeTrackerClosureInput,
  recordCurrentUserRetentionOffer,
} from "../../src/server/lifecycle/lifecycle-outcome-adapter.ts";

const CARD_ID = "a1111111-1111-4111-8111-111111111111";
const VERSION_ID = "b2222222-2222-4222-8222-222222222222";
const RETENTION_ID = "c3333333-3333-4333-8333-333333333333";
const REVIEW_ID = "d4444444-4444-4444-8444-444444444444";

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

const activeRow = {
  lifecycle_status: "active",
  local_today: "2026-08-22",
  latest_retention_offer_id: RETENTION_ID,
  latest_retention_offered_on: "2026-08-20",
  latest_retention_expires_on: "2026-09-20",
  latest_retention_card_product_version_id: VERSION_ID,
  latest_retention_estimated_value: "250.00",
  latest_retention_currency: "USD",
  latest_retention_offer_summary: "Statement credit after meeting issuer terms.",
  retention_offer_count: "2",
  latest_annual_review_id: REVIEW_ID,
  latest_annual_review_on: "2026-08-21",
  points_reviewed: true,
  certificates_reviewed: false,
  benefits_reviewed: true,
  subscriptions_reviewed: false,
  closure_ready: false,
  closed_on: null,
  lifecycle_event_count: 4,
};

describe("private lifecycle-outcome server adapter", () => {
  it("normalizes narrow retention and exact tracker-closure inputs", () => {
    assert.deepEqual(normalizeRetentionOfferInput({
      offeredOn: "2026-08-20",
      expiresOn: "",
      estimatedValue: " 250.00 ",
      offerSummary: "  Statement credit after meeting issuer terms.  ",
    }), {
      offeredOn: "2026-08-20",
      expiresOn: null,
      estimatedValue: "250",
      offerSummary: "Statement credit after meeting issuer terms.",
    });
    assert.deepEqual(normalizeTrackerClosureInput({
      closedOn: "2026-08-22",
      confirmation: "CLOSE IN TRACKER",
    }), {
      closedOn: "2026-08-22",
      confirmation: "CLOSE IN TRACKER",
    });
  });

  it("rejects invalid dates, values, summaries, and approximate confirmation", () => {
    for (const input of [
      { offeredOn: "2026-02-31", expiresOn: "", estimatedValue: "0", offerSummary: "Offer" },
      { offeredOn: "2026-08-20", expiresOn: "2026-08-19", estimatedValue: "0", offerSummary: "Offer" },
      { offeredOn: "2026-08-20", expiresOn: "", estimatedValue: "-1", offerSummary: "Offer" },
      { offeredOn: "2026-08-20", expiresOn: "", estimatedValue: "1e3", offerSummary: "Offer" },
      { offeredOn: "2026-08-20", expiresOn: "", estimatedValue: "0", offerSummary: "" },
      { offeredOn: "2026-08-20", expiresOn: "", estimatedValue: "0", offerSummary: "x".repeat(1001) },
    ]) {
      assert.throws(
        () => normalizeRetentionOfferInput(input),
        (error: unknown) => error instanceof LifecycleOutcomeError && error.code === "INVALID_INPUT",
      );
    }
    assert.throws(
      () => normalizeTrackerClosureInput({ closedOn: "2026-08-22", confirmation: "CLOSE" }),
      (error: unknown) => error instanceof LifecycleOutcomeError && error.code === "INVALID_INPUT",
    );
  });

  it("reads retention history and unresolved closure checks without inventing readiness", async () => {
    const client = fakeClient(async (name, args) => {
      assert.equal(name, "get_current_user_card_lifecycle_outcomes");
      assert.deepEqual(args, { input_card_id: CARD_ID });
      return { data: [activeRow], error: null };
    });
    assert.deepEqual(await getCurrentUserCardLifecycleOutcomes(client, CARD_ID), {
      lifecycleStatus: "active",
      localToday: "2026-08-22",
      latestRetentionOffer: {
        retentionOfferId: RETENTION_ID,
        offeredOn: "2026-08-20",
        expiresOn: "2026-09-20",
        cardProductVersionId: VERSION_ID,
        estimatedValue: "250",
        currency: "USD",
        offerSummary: "Statement credit after meeting issuer terms.",
      },
      retentionOfferCount: 2,
      latestAnnualReviewId: REVIEW_ID,
      latestAnnualReviewOn: "2026-08-21",
      unresolvedChecklist: ["certificates", "subscriptions"],
      closureReady: false,
      closedOn: null,
      lifecycleEventCount: 4,
    });
  });

  it("preserves explicit empty and closed states", async () => {
    const emptyRow = {
      lifecycle_status: "active",
      local_today: "2026-08-22",
      latest_retention_offer_id: null,
      retention_offer_count: 0,
      latest_annual_review_id: null,
      latest_annual_review_on: null,
      points_reviewed: null,
      certificates_reviewed: null,
      benefits_reviewed: null,
      subscriptions_reviewed: null,
      closure_ready: false,
      closed_on: null,
      lifecycle_event_count: 0,
    };
    const empty = fakeClient(async () => ({ data: [emptyRow], error: null }));
    assert.equal((await getCurrentUserCardLifecycleOutcomes(empty, CARD_ID)).latestRetentionOffer, null);

    const closed = fakeClient(async () => ({
      data: [{
        ...activeRow,
        lifecycle_status: "closed",
        certificates_reviewed: true,
        subscriptions_reviewed: true,
        closure_ready: false,
        closed_on: "2026-08-22",
      }],
      error: null,
    }));
    const closedSummary = await getCurrentUserCardLifecycleOutcomes(closed, CARD_ID);
    assert.equal(closedSummary.lifecycleStatus, "closed");
    assert.equal(closedSummary.closedOn, "2026-08-22");
    assert.equal(closedSummary.closureReady, false);
  });

  it("uses owner-derived commands without accepting currency, catalog, owner, or issuer action fields", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = [];
    const client = fakeClient(async (name, args) => {
      calls.push({ name, args });
      return { data: "1", error: null };
    });
    assert.equal(await recordCurrentUserRetentionOffer(client, CARD_ID, {
      offeredOn: "2026-08-20",
      expiresOn: "2026-09-20",
      estimatedValue: "250",
      offerSummary: "Statement credit after meeting issuer terms.",
    }), 1);
    assert.equal(await closeCurrentUserCardInTracker(client, CARD_ID, {
      closedOn: "2026-08-22",
      confirmation: "CLOSE IN TRACKER",
    }), 1);
    assert.deepEqual(calls, [
      {
        name: "record_current_user_retention_offer",
        args: {
          input_card_id: CARD_ID,
          input_offered_on: "2026-08-20",
          input_expires_on: "2026-09-20",
          input_estimated_value: "250",
          input_offer_summary: "Statement credit after meeting issuer terms.",
        },
      },
      {
        name: "close_current_user_card_in_tracker",
        args: {
          input_card_id: CARD_ID,
          input_closed_on: "2026-08-22",
          input_confirmation: "CLOSE IN TRACKER",
        },
      },
    ]);
    for (const prohibited of ["owner", "currency", "catalog", "issuer_action", "transaction", "merchant", "balance"]) {
      assert.equal(calls.some((call) => Object.keys(call.args ?? {}).some((key) => key.includes(prohibited))), false);
    }
  });

  it("fails closed for malformed readiness, ids, and RPC results", async () => {
    const malformed = fakeClient(async () => ({ data: [{ ...activeRow, closure_ready: true }], error: null }));
    await assert.rejects(
      getCurrentUserCardLifecycleOutcomes(malformed, CARD_ID),
      (error: unknown) => error instanceof LifecycleOutcomeError && error.code === "LIST_FAILED",
    );
    await assert.rejects(
      getCurrentUserCardLifecycleOutcomes(malformed, "bad-id"),
      (error: unknown) => error instanceof LifecycleOutcomeError && error.code === "INVALID_INPUT",
    );
    const failed = fakeClient(async () => ({ data: 2, error: null }));
    await assert.rejects(
      closeCurrentUserCardInTracker(failed, CARD_ID, { closedOn: "2026-08-22", confirmation: "CLOSE IN TRACKER" }),
      (error: unknown) => error instanceof LifecycleOutcomeError && error.code === "UPDATE_FAILED",
    );
  });
});
