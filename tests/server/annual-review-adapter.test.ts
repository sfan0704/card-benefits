import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  AnnualReviewError,
  getCurrentUserCardAnnualReview,
  normalizeAnnualReviewInput,
  recordCurrentUserAnnualReview,
} from "../../src/server/lifecycle/annual-review-adapter.ts";

const CARD_ID = "a1111111-1111-4111-8111-111111111111";
const VERSION_ID = "b2222222-2222-4222-8222-222222222222";
const REVIEW_ID = "c3333333-3333-4333-8333-333333333333";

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

const currentEvidence = {
  current_card_product_version_id: VERSION_ID,
  current_annual_fee: "895.00",
  current_currency: "USD",
  current_catalog_recurring_face_value: 1920,
  current_catalog_known_recurring_item_count: "6",
  current_catalog_unknown_recurring_item_count: 0,
  current_catalog_one_time_item_count: 0,
  current_catalog_status: "verified",
};

const latestEvidence = {
  latest_review_id: REVIEW_ID,
  latest_review_on: "2026-08-22",
  latest_card_product_version_id: VERSION_ID,
  latest_annual_fee: "895.00",
  latest_currency: "USD",
  latest_catalog_recurring_face_value: "1920.00",
  latest_catalog_known_recurring_item_count: 6,
  latest_catalog_unknown_recurring_item_count: 0,
  latest_catalog_one_time_item_count: 0,
  latest_catalog_status: "verified",
  expected_recurring_value: "1000.00",
  realized_recurring_value: 800,
  first_year_only_value: "1200.00",
  one_time_current_year_value: "100.00",
  points_reviewed: true,
  certificates_reviewed: false,
  benefits_reviewed: true,
  subscriptions_reviewed: false,
  note: "Move subscriptions first.",
};

describe("private annual-review server adapter", () => {
  it("normalizes only non-negative separate values, checklist flags, date, and note", () => {
    assert.deepEqual(normalizeAnnualReviewInput({
      reviewOn: "2026-08-22",
      expectedRecurringValue: " 1000.00 ",
      realizedRecurringValue: "800",
      firstYearOnlyValue: "1200.0",
      oneTimeCurrentYearValue: "100.00",
      pointsReviewed: "reviewed",
      certificatesReviewed: null,
      benefitsReviewed: "reviewed",
      subscriptionsReviewed: undefined,
      note: "  Move subscriptions first.  ",
    }), {
      reviewOn: "2026-08-22",
      expectedRecurringValue: "1000",
      realizedRecurringValue: "800",
      firstYearOnlyValue: "1200",
      oneTimeCurrentYearValue: "100",
      pointsReviewed: true,
      certificatesReviewed: false,
      benefitsReviewed: true,
      subscriptionsReviewed: false,
      note: "Move subscriptions first.",
    });
  });

  it("rejects invalid dates, negative/ambiguous/huge values, flags, and notes", () => {
    const valid = {
      reviewOn: "2026-08-22",
      expectedRecurringValue: "0",
      realizedRecurringValue: "0",
      firstYearOnlyValue: "0",
      oneTimeCurrentYearValue: "0",
      pointsReviewed: null,
      certificatesReviewed: null,
      benefitsReviewed: null,
      subscriptionsReviewed: null,
      note: null,
    };
    for (const input of [
      { ...valid, reviewOn: "2026-02-31" },
      { ...valid, expectedRecurringValue: "-1" },
      { ...valid, realizedRecurringValue: "1e3" },
      { ...valid, firstYearOnlyValue: "1,000" },
      { ...valid, oneTimeCurrentYearValue: "1000000000" },
      { ...valid, pointsReviewed: "yes" },
      { ...valid, note: "x".repeat(2001) },
    ]) {
      assert.throws(
        () => normalizeAnnualReviewInput(input),
        (error: unknown) => error instanceof AnnualReviewError && error.code === "INVALID_INPUT",
      );
    }
  });

  it("reads current catalog evidence and keeps latest value categories separate", async () => {
    const client = fakeClient(async (name, args) => {
      assert.equal(name, "get_current_user_card_annual_review");
      assert.deepEqual(args, { input_card_id: CARD_ID });
      return {
        data: [{
          ready: true,
          local_today: "2026-08-22",
          ...currentEvidence,
          ...latestEvidence,
          review_count: "2",
        }],
        error: null,
      };
    });
    const summary = await getCurrentUserCardAnnualReview(client, CARD_ID);
    assert.equal(summary.currentCatalog?.annualFee, "895");
    assert.equal(summary.currentCatalog?.recurringFaceValue, "1920");
    assert.equal(summary.latestReview?.expectedRecurringValue, "1000");
    assert.equal(summary.latestReview?.realizedRecurringValue, "800");
    assert.equal(summary.latestReview?.firstYearOnlyValue, "1200");
    assert.equal(summary.latestReview?.oneTimeCurrentYearValue, "100");
    assert.equal(summary.latestReview?.netExpectedRecurringValue, "105");
    assert.equal(summary.latestReview?.netRealizedRecurringValue, "-95");
    assert.deepEqual(summary.latestReview?.unresolvedChecklist, ["certificates", "subscriptions"]);
    assert.equal(summary.reviewCount, 2);
  });

  it("preserves an explicit not-ready state before catalog confirmation", async () => {
    const client = fakeClient(async () => ({
      data: [{
        ready: false,
        local_today: "2026-08-22",
        current_card_product_version_id: null,
        current_annual_fee: null,
        current_currency: null,
        current_catalog_recurring_face_value: null,
        current_catalog_known_recurring_item_count: 0,
        current_catalog_unknown_recurring_item_count: 0,
        current_catalog_one_time_item_count: 0,
        current_catalog_status: null,
        latest_review_id: null,
        review_count: 0,
      }],
      error: null,
    }));
    assert.deepEqual(await getCurrentUserCardAnnualReview(client, CARD_ID), {
      ready: false,
      localToday: "2026-08-22",
      currentCatalog: null,
      latestReview: null,
      reviewCount: 0,
    });
  });

  it("records through the owner-derived command without catalog or owner inputs", async () => {
    let observedArgs: Record<string, unknown> | undefined;
    const client = fakeClient(async (name, args) => {
      assert.equal(name, "record_current_user_annual_review");
      observedArgs = args;
      return { data: "1", error: null };
    });
    assert.equal(await recordCurrentUserAnnualReview(client, CARD_ID, {
      reviewOn: "2026-08-22",
      expectedRecurringValue: "1000",
      realizedRecurringValue: "800",
      firstYearOnlyValue: "1200",
      oneTimeCurrentYearValue: "100",
      pointsReviewed: "reviewed",
      certificatesReviewed: null,
      benefitsReviewed: "reviewed",
      subscriptionsReviewed: null,
      note: "Move subscriptions first.",
    }), 1);
    assert.deepEqual(observedArgs, {
      input_card_id: CARD_ID,
      input_review_on: "2026-08-22",
      input_expected_recurring_value: "1000",
      input_realized_recurring_value: "800",
      input_first_year_only_value: "1200",
      input_one_time_current_year_value: "100",
      input_points_reviewed: true,
      input_certificates_reviewed: false,
      input_benefits_reviewed: true,
      input_subscriptions_reviewed: false,
      input_note: "Move subscriptions first.",
    });
    for (const prohibited of ["owner", "annual_fee", "catalog", "transaction", "merchant", "purchase", "balance"]) {
      assert.equal(Object.keys(observedArgs ?? {}).some((key) => key.includes(prohibited)), false);
    }
  });

  it("fails closed for malformed rows, ids, and RPC responses", async () => {
    const malformed = fakeClient(async () => ({
      data: [{ ready: true, local_today: "2026-08-22", ...currentEvidence, current_annual_fee: -1, latest_review_id: null, review_count: 0 }],
      error: null,
    }));
    await assert.rejects(
      getCurrentUserCardAnnualReview(malformed, CARD_ID),
      (error: unknown) => error instanceof AnnualReviewError && error.code === "LIST_FAILED",
    );
    await assert.rejects(
      getCurrentUserCardAnnualReview(malformed, "bad-id"),
      (error: unknown) => error instanceof AnnualReviewError && error.code === "INVALID_INPUT",
    );
    const failed = fakeClient(async () => ({ data: 2, error: null }));
    await assert.rejects(
      recordCurrentUserAnnualReview(failed, CARD_ID, {
        reviewOn: "2026-08-22",
        expectedRecurringValue: "0",
        realizedRecurringValue: "0",
        firstYearOnlyValue: "0",
        oneTimeCurrentYearValue: "0",
      }),
      (error: unknown) => error instanceof AnnualReviewError && error.code === "UPDATE_FAILED",
    );
  });
});
