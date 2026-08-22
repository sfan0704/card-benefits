import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  correctCurrentUserWelcomeOfferTerms,
  createCurrentUserWelcomeOffer,
  getCurrentUserCardWelcomeOffer,
  normalizeWelcomeOfferTerms,
  setCurrentUserWelcomeOfferState,
  setCurrentUserWelcomeOfferTotal,
  WelcomeOfferError,
} from "../../src/server/lifecycle/welcome-offer-adapter.ts";

const CARD_ID = "a1111111-1111-4111-8111-111111111111";
const OFFER_ID = "b2222222-2222-4222-8222-222222222222";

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

const terms = {
  startsOn: "2026-08-01",
  deadline: "2026-11-15",
  spendTarget: "4000",
  rewardAmount: "90000",
  rewardUnit: "miles",
  timezone: "America/Los_Angeles",
};

const row = {
  offer_id: OFFER_ID,
  starts_on: terms.startsOn,
  deadline: terms.deadline,
  spend_target: "4000.00",
  reward_amount: 90000,
  reward_unit: terms.rewardUnit,
  timezone: terms.timezone,
  local_today: "2026-08-21",
  progress_state: "tracking",
  reported_total: "800.00",
  remaining_amount: 3200,
  days_remaining: "86",
  progress_event_count: "4",
  term_event_count: 2,
};

describe("private welcome-offer server adapter", () => {
  it("normalizes dates, positive decimals, reward units, and IANA timezones", () => {
    assert.deepEqual(normalizeWelcomeOfferTerms({
      ...terms,
      spendTarget: " 4000.00 ",
      rewardAmount: "90000.0",
      rewardUnit: " Miles ",
    }), terms);
  });

  it("rejects malformed, ambiguous, and reversed terms", () => {
    for (const invalid of [
      { ...terms, startsOn: "2026-02-31" },
      { ...terms, deadline: "2026-07-31" },
      { ...terms, spendTarget: "0" },
      { ...terms, spendTarget: "1e3" },
      { ...terms, rewardAmount: "1,000" },
      { ...terms, rewardUnit: "points\nowner" },
      { ...terms, timezone: "Not/A_Timezone" },
    ]) {
      assert.throws(
        () => normalizeWelcomeOfferTerms(invalid),
        (error: unknown) => error instanceof WelcomeOfferError && error.code === "INVALID_INPUT",
      );
    }
  });

  it("reads one strict owner-scoped projection and preserves unknown distinctly", async () => {
    const client = fakeClient(async (name, args) => {
      assert.equal(name, "get_current_user_card_welcome_offer");
      assert.deepEqual(args, { input_card_id: CARD_ID });
      return { data: [row], error: null };
    });
    assert.deepEqual(await getCurrentUserCardWelcomeOffer(client, CARD_ID), {
      offerId: OFFER_ID,
      ...terms,
      localToday: "2026-08-21",
      progressState: "tracking",
      reportedTotal: "800",
      remainingAmount: "3200",
      daysRemaining: 86,
      progressEventCount: 4,
      termEventCount: 2,
    });

    const unknownClient = fakeClient(async () => ({
      data: [{ ...row, progress_state: "unknown", reported_total: null, remaining_amount: null }],
      error: null,
    }));
    assert.equal((await getCurrentUserCardWelcomeOffer(unknownClient, CARD_ID))?.reportedTotal, null);
  });

  it("creates and corrects terms without sending owner or transaction data", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = [];
    const client = fakeClient(async (name, args) => {
      calls.push({ name, args });
      return name === "create_current_user_welcome_offer"
        ? { data: OFFER_ID, error: null }
        : { data: "1", error: null };
    });

    assert.equal(await createCurrentUserWelcomeOffer(client, CARD_ID, terms), OFFER_ID);
    assert.equal(await correctCurrentUserWelcomeOfferTerms(client, OFFER_ID, terms), 1);
    assert.deepEqual(calls, [
      {
        name: "create_current_user_welcome_offer",
        args: {
          input_card_id: CARD_ID,
          input_starts_on: terms.startsOn,
          input_deadline: terms.deadline,
          input_spend_target: terms.spendTarget,
          input_reward_amount: terms.rewardAmount,
          input_reward_unit: terms.rewardUnit,
          input_timezone: terms.timezone,
        },
      },
      {
        name: "correct_current_user_welcome_offer_terms",
        args: {
          input_welcome_offer_id: OFFER_ID,
          input_starts_on: terms.startsOn,
          input_deadline: terms.deadline,
          input_spend_target: terms.spendTarget,
          input_reward_amount: terms.rewardAmount,
          input_reward_unit: terms.rewardUnit,
          input_timezone: terms.timezone,
        },
      },
    ]);
    for (const call of calls) {
      for (const prohibited of ["owner", "transaction", "merchant", "purchase", "balance", "card_number", "access_token"]) {
        assert.equal(Object.keys(call.args ?? {}).some((key) => key.includes(prohibited)), false);
      }
    }
  });

  it("appends only a cumulative total or allowlisted state", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = [];
    const client = fakeClient(async (name, args) => {
      calls.push({ name, args });
      return { data: 1, error: null };
    });
    assert.equal(await setCurrentUserWelcomeOfferTotal(client, OFFER_ID, "800.00"), 1);
    assert.equal(await setCurrentUserWelcomeOfferState(client, OFFER_ID, "completed"), 1);
    assert.deepEqual(calls, [
      {
        name: "set_current_user_welcome_offer_total",
        args: { input_welcome_offer_id: OFFER_ID, input_reported_total: "800" },
      },
      {
        name: "set_current_user_welcome_offer_state",
        args: { input_welcome_offer_id: OFFER_ID, input_state: "completed" },
      },
    ]);
  });

  it("fails closed for bad ids, rows, states, totals, and RPC results", async () => {
    const client = fakeClient(async () => ({ data: [{ ...row, remaining_amount: 999 }], error: null }));
    await assert.rejects(
      getCurrentUserCardWelcomeOffer(client, CARD_ID),
      (error: unknown) => error instanceof WelcomeOfferError && error.code === "LIST_FAILED",
    );
    await assert.rejects(
      getCurrentUserCardWelcomeOffer(client, "not-a-uuid"),
      (error: unknown) => error instanceof WelcomeOfferError && error.code === "INVALID_INPUT",
    );
    await assert.rejects(
      setCurrentUserWelcomeOfferTotal(client, OFFER_ID, "-1"),
      (error: unknown) => error instanceof WelcomeOfferError && error.code === "INVALID_INPUT",
    );
    await assert.rejects(
      setCurrentUserWelcomeOfferState(client, OFFER_ID, "reward_received"),
      (error: unknown) => error instanceof WelcomeOfferError && error.code === "INVALID_INPUT",
    );

    const failed = fakeClient(async () => ({ data: null, error: { message: "redacted" } }));
    await assert.rejects(
      createCurrentUserWelcomeOffer(failed, CARD_ID, terms),
      (error: unknown) => error instanceof WelcomeOfferError && error.code === "CREATE_FAILED",
    );
  });
});
