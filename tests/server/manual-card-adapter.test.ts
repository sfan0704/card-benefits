import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  addCurrentUserManualCard,
  getCurrentUserCard,
  listCurrentUserCards,
  ManualCardError,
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
