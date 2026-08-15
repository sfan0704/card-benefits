import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  AccountDataError,
  exportCurrentUserData,
  requestCurrentUserDeletion,
} from "../../src/server/account/account-data-adapter.ts";

function fakeClient(responses: Readonly<Record<string, { data: unknown; error: Error | null }>>) {
  const calls: string[] = [];
  const client = {
    schema(schemaName: string) {
      assert.equal(schemaName, "app");
      return {
        async rpc(functionName: string) {
          calls.push(functionName);
          return responses[functionName] ?? { data: null, error: new Error("missing response") };
        },
      };
    },
  } as unknown as SupabaseClient;
  return { calls, client };
}

describe("account data server adapter", () => {
  it("exports only the object returned by the owner-scoped database function", async () => {
    const payload = { schema_version: 1, user_cards: [] };
    const { calls, client } = fakeClient({ export_current_user_data: { data: payload, error: null } });

    assert.deepEqual(await exportCurrentUserData(client), payload);
    assert.deepEqual(calls, ["export_current_user_data"]);
  });

  it("fails closed when the export result is malformed", async () => {
    const { client } = fakeClient({ export_current_user_data: { data: [], error: null } });

    await assert.rejects(
      exportCurrentUserData(client),
      (error: unknown) => error instanceof AccountDataError && error.code === "EXPORT_FAILED",
    );
  });

  it("records an owner-scoped deletion request without accepting an owner identifier", async () => {
    const requestedAt = "2026-08-03T18:00:00.000Z";
    const { calls, client } = fakeClient({ request_account_deletion: { data: requestedAt, error: null } });

    assert.equal(await requestCurrentUserDeletion(client), requestedAt);
    assert.deepEqual(calls, ["request_account_deletion"]);
  });
});
