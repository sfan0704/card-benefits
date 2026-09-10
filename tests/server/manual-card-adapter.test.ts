import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  addCurrentUserManualCard,
  correctCurrentUserCardDates,
  getCurrentUserCard,
  listCurrentUserCards,
  ManualCardError,
  normalizeCardDateInput,
  normalizeManualCardInput,
} from "../../src/server/portfolio/manual-card-adapter.ts";

const CARD_ID = "a1111111-1111-4111-8111-111111111111";

function fakeClient(
  handler: (name: string, args: Record<string, unknown> | undefined) => Promise<{ data: unknown; error: unknown }>,
): SupabaseClient {
  return {
    schema(schemaName: string) {
      assert.equal(schemaName, "app");
      return {
        rpc(name: string, args?: Record<string, unknown>) {
          return handler(name, args);
        },
      };
    },
  } as unknown as SupabaseClient;
}

const cardRow = {
  id: CARD_ID,
  issuer_name: "Example Issuer",
  product_name: "Private Rewards Card",
  nickname: "Primary",
  opened_on: "2026-01-15",
  anniversary_month: 1,
  anniversary_day: 15,
  lifecycle_timezone: "America/New_York",
  next_review_on: "2027-01-15",
  lifecycle_status: "active",
  identification_source: "manual",
  created_at: "2026-08-15T00:00:00Z",
};

describe("manual card portfolio server adapter", () => {
  it("normalizes the narrow allowed manual-card input", () => {
    assert.deepEqual(
      normalizeManualCardInput({
        issuerName: "  Example Issuer ",
        productName: " Private Rewards Card ",
        nickname: "  Primary ",
        openedOn: "2026-01-15",
      }),
      {
        issuerName: "Example Issuer",
        productName: "Private Rewards Card",
        nickname: "Primary",
        openedOn: "2026-01-15",
      },
    );
  });

  it("rejects missing, excessive, control-character, and future input", () => {
    for (const input of [
      { issuerName: "", productName: "Card" },
      { issuerName: "Issuer", productName: "x".repeat(161) },
      { issuerName: "Issuer\n", productName: "Card" },
      { issuerName: "Issuer", productName: "Card", openedOn: "2999-01-01" },
      { issuerName: "Issuer", productName: "Card", openedOn: "2026-02-31" },
    ]) {
      assert.throws(
        () => normalizeManualCardInput(input),
        (error: unknown) => error instanceof ManualCardError && error.code === "INVALID_INPUT",
      );
    }
  });

  it("normalizes explicit opening, anniversary, and timezone choices", () => {
    assert.deepEqual(normalizeCardDateInput({
      openedOn: "2026-02-28",
      anniversaryMode: "opening_date",
      anniversaryMonth: "",
      anniversaryDay: "",
      lifecycleTimezone: "America/New_York",
    }), {
      openedOn: "2026-02-28",
      anniversaryMonth: 2,
      anniversaryDay: 28,
      lifecycleTimezone: "America/New_York",
    });
    assert.deepEqual(normalizeCardDateInput({
      openedOn: "2026-01-15",
      anniversaryMode: "custom",
      anniversaryMonth: "2",
      anniversaryDay: "29",
      lifecycleTimezone: "America/Los_Angeles",
    }), {
      openedOn: "2026-01-15",
      anniversaryMonth: 2,
      anniversaryDay: 29,
      lifecycleTimezone: "America/Los_Angeles",
    });
    assert.deepEqual(normalizeCardDateInput({
      openedOn: "",
      anniversaryMode: "custom",
      anniversaryMonth: "5",
      anniversaryDay: "26",
      lifecycleTimezone: "America/New_York",
    }), {
      openedOn: null,
      anniversaryMonth: 5,
      anniversaryDay: 26,
      lifecycleTimezone: "America/New_York",
    });
  });

  it("rejects invalid anniversary rules, dates, and timezones", () => {
    for (const input of [
      { openedOn: "2026-01-15", anniversaryMode: "custom", anniversaryMonth: "2", anniversaryDay: "30", lifecycleTimezone: "America/New_York" },
      { openedOn: "2026-01-15", anniversaryMode: "guess", anniversaryMonth: "1", anniversaryDay: "15", lifecycleTimezone: "America/New_York" },
      { openedOn: "2026-02-31", anniversaryMode: "opening_date", lifecycleTimezone: "America/New_York" },
      { openedOn: "", anniversaryMode: "opening_date", lifecycleTimezone: "America/New_York" },
      { openedOn: "2026-01-15", anniversaryMode: "opening_date", lifecycleTimezone: "Not/A_Timezone" },
    ]) {
      assert.throws(
        () => normalizeCardDateInput(input),
        (error: unknown) => error instanceof ManualCardError && error.code === "INVALID_INPUT",
      );
    }
  });

  it("adds a card without sending an owner identifier or prohibited data", async () => {
    let observedArgs: Record<string, unknown> | undefined;
    const client = fakeClient(async (name, args) => {
      assert.equal(name, "add_manual_card");
      observedArgs = args;
      return { data: CARD_ID, error: null };
    });

    assert.equal(
      await addCurrentUserManualCard(client, {
        issuerName: "Example Issuer",
        productName: "Private Rewards Card",
        nickname: "",
        openedOn: "",
      }),
      CARD_ID,
    );
    assert.deepEqual(observedArgs, {
      input_issuer_name: "Example Issuer",
      input_product_name: "Private Rewards Card",
      input_nickname: null,
      input_opened_on: null,
    });
    for (const prohibited of ["owner", "transaction", "balance", "card_number", "last_four", "access_token"]) {
      assert.equal(Object.keys(observedArgs ?? {}).some((key) => key.includes(prohibited)), false);
    }
  });

  it("lists and retrieves only well-formed owner-scoped rows", async () => {
    const client = fakeClient(async (name, args) => {
      if (name === "list_current_user_cards") return { data: [cardRow], error: null };
      assert.equal(name, "get_current_user_card");
      assert.deepEqual(args, { input_card_id: CARD_ID });
      return { data: [cardRow], error: null };
    });

    const cards = await listCurrentUserCards(client);
    assert.equal(cards.length, 1);
    assert.equal(cards[0]?.issuerName, "Example Issuer");
    assert.equal((await getCurrentUserCard(client, CARD_ID))?.productName, "Private Rewards Card");
    assert.equal((await getCurrentUserCard(client, CARD_ID))?.nextReviewOn, "2027-01-15");
  });

  it("accepts a calculated review when only the renewal anniversary is known", async () => {
    const anniversaryOnlyRow = {
      ...cardRow,
      opened_on: null,
      anniversary_month: 5,
      anniversary_day: 26,
      next_review_on: "2027-05-26",
    };
    const client = fakeClient(async () => ({ data: [anniversaryOnlyRow], error: null }));

    const card = await getCurrentUserCard(client, CARD_ID);
    assert.equal(card?.openedOn, null);
    assert.equal(card?.anniversaryMonth, 5);
    assert.equal(card?.anniversaryDay, 26);
    assert.equal(card?.nextReviewOn, "2027-05-26");
  });

  it("corrects card dates through an owner-derived command", async () => {
    let observedArgs: Record<string, unknown> | undefined;
    const client = fakeClient(async (name, args) => {
      assert.equal(name, "correct_current_user_card_dates");
      observedArgs = args;
      return { data: "1", error: null };
    });

    assert.equal(await correctCurrentUserCardDates(client, CARD_ID, {
      openedOn: "2026-01-15",
      anniversaryMode: "opening_date",
      anniversaryMonth: "",
      anniversaryDay: "",
      lifecycleTimezone: "America/New_York",
    }), 1);
    assert.deepEqual(observedArgs, {
      input_card_id: CARD_ID,
      input_opened_on: "2026-01-15",
      input_anniversary_month: 1,
      input_anniversary_day: 15,
      input_timezone: "America/New_York",
    });
    assert.equal(Object.keys(observedArgs ?? {}).some((key) => key.includes("owner")), false);
  });

  it("returns not found without querying for a malformed direct ID", async () => {
    const client = fakeClient(async () => {
      throw new Error("RPC should not run");
    });
    assert.equal(await getCurrentUserCard(client, "not-a-uuid"), null);
  });

  it("fails closed for malformed database results and RPC errors", async () => {
    const malformed = fakeClient(async () => ({ data: [{ ...cardRow, issuer_name: "" }], error: null }));
    await assert.rejects(
      listCurrentUserCards(malformed),
      (error: unknown) => error instanceof ManualCardError && error.code === "LIST_FAILED",
    );

    const failed = fakeClient(async () => ({ data: null, error: { message: "redacted" } }));
    await assert.rejects(
      addCurrentUserManualCard(failed, { issuerName: "Issuer", productName: "Card" }),
      (error: unknown) => error instanceof ManualCardError && error.code === "ADD_FAILED",
    );
  });
});
