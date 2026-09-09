import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  AuthBoundaryError,
  beginDisposableTestSession,
  beginGoogleOAuth,
  completeOAuthCallback,
  ensureApplicationUser,
  readVerifiedSupabaseIdentity,
  signOutCurrentSession,
} from "../../src/server/auth/supabase-auth-adapter.ts";

const ISSUER = "https://example-project.supabase.co/auth/v1";
const SUBJECT_A = "10000000-0000-4000-8000-000000000001";
const SUBJECT_B = "20000000-0000-4000-8000-000000000002";

interface FakeOptions {
  activeUserId?: string | null;
  claimsSubject?: string;
  exchangeError?: Error | null;
  oauthUrl?: string | null;
  ownerError?: { code: string; message: string } | null;
  ownerId?: string | null;
  signOutError?: Error | null;
  userError?: Error | null;
  passwordSignInError?: Error | null;
  signUpError?: Error | null;
}

function fakeClient(options: FakeOptions = {}) {
  const calls: { callbackUrl?: string; code?: string; signOutScope?: string; signInEmail?: string; signUpEmail?: string } = {};
  const client = {
    auth: {
      async signInWithOAuth(input: { options: { redirectTo: string } }) {
        calls.callbackUrl = input.options.redirectTo;
        return { data: { url: options.oauthUrl ?? "https://example-project.supabase.co/auth/v1/authorize" }, error: null };
      },
      async signInWithPassword(input: { email: string }) {
        calls.signInEmail = input.email;
        return {
          data: options.passwordSignInError ? { session: null, user: null } : { session: {}, user: { id: SUBJECT_A } },
          error: options.passwordSignInError ?? null,
        };
      },
      async signUp(input: { email: string }) {
        calls.signUpEmail = input.email;
        return {
          data: options.signUpError ? { session: null, user: null } : { session: {}, user: { id: SUBJECT_A } },
          error: options.signUpError ?? null,
        };
      },
      async exchangeCodeForSession(code: string) {
        calls.code = code;
        return { data: { session: null, user: null }, error: options.exchangeError ?? null };
      },
      async getClaims() {
        return {
          data: { claims: { iss: ISSUER, sub: options.claimsSubject ?? SUBJECT_A } },
          error: null,
        };
      },
      async getUser() {
        const defaultUserId = options.claimsSubject ?? SUBJECT_A;
        const userId = "activeUserId" in options ? options.activeUserId : defaultUserId;
        return {
          data: { user: userId ? { id: userId } : null },
          error: options.userError ?? null,
        };
      },
      async signOut(input: { scope: string }) {
        calls.signOutScope = input.scope;
        return { error: options.signOutError ?? null };
      },
    },
    schema(schemaName: string) {
      assert.equal(schemaName, "app");
      return {
        async rpc(functionName: string) {
          assert.equal(functionName, "ensure_current_user");
          return {
            data: options.ownerError ? null : (options.ownerId ?? "a0000000-0000-0000-0000-000000000001"),
            error: options.ownerError ?? null,
          };
        },
      };
    },
  } as unknown as SupabaseClient;
  return { calls, client };
}

describe("Supabase Auth server adapter", () => {
  it("starts only a Supabase-hosted Google OAuth redirect", async () => {
    const { calls, client } = fakeClient();
    const result = await beginGoogleOAuth(
      client,
      "https://app.example/auth/callback",
      "https://example-project.supabase.co",
    );
    assert.equal(result, "https://example-project.supabase.co/auth/v1/authorize");
    assert.equal(calls.callbackUrl, "https://app.example/auth/callback");

    const wrongOrigin = fakeClient({ oauthUrl: "https://attacker.example/authorize" }).client;
    await assert.rejects(
      beginGoogleOAuth(wrongOrigin, "https://app.example/auth/callback", "https://example-project.supabase.co"),
      (error: unknown) => error instanceof AuthBoundaryError && error.code === "AUTH_START_FAILED",
    );
  });

  it("exchanges a callback code and projects only verified identity claims", async () => {
    const { calls, client } = fakeClient();
    assert.deepEqual(await completeOAuthCallback(client, "synthetic-code"), {
      issuer: ISSUER,
      subject: SUBJECT_A,
      authenticationMethod: "supabase_auth",
    });
    assert.equal(calls.code, "synthetic-code");
  });

  it("uses password auth only for a caller-gated disposable test session", async () => {
    const existing = fakeClient();
    assert.equal((await beginDisposableTestSession(existing.client, "alex@card-benefits.test", "synthetic-password")).subject, SUBJECT_A);
    assert.equal(existing.calls.signInEmail, "alex@card-benefits.test");
    assert.equal(existing.calls.signUpEmail, undefined);

    const newUser = fakeClient({ passwordSignInError: new Error("not found") });
    assert.equal((await beginDisposableTestSession(newUser.client, "blake@card-benefits.test", "synthetic-password")).subject, SUBJECT_A);
    assert.equal(newUser.calls.signUpEmail, "blake@card-benefits.test");
  });

  it("fails callback and claim errors with sanitized codes", async () => {
    const exchangeFailure = fakeClient({ exchangeError: new Error("provider detail") }).client;
    await assert.rejects(
      completeOAuthCallback(exchangeFailure, "synthetic-code"),
      (error: unknown) => error instanceof AuthBoundaryError && error.code === "CALLBACK_EXCHANGE_FAILED",
    );

    const malformedClaims = fakeClient({ claimsSubject: "not-a-uuid" }).client;
    await assert.rejects(
      readVerifiedSupabaseIdentity(malformedClaims),
      (error: unknown) => error instanceof AuthBoundaryError && error.code === "SESSION_INVALID",
    );
  });

  it("rejects a signed token when the backing Auth user no longer exists", async () => {
    const deletedUser = fakeClient({ activeUserId: null }).client;
    await assert.rejects(
      readVerifiedSupabaseIdentity(deletedUser),
      (error: unknown) => error instanceof AuthBoundaryError && error.code === "SESSION_INVALID",
    );

    const mismatchedUser = fakeClient({ activeUserId: SUBJECT_B }).client;
    await assert.rejects(
      readVerifiedSupabaseIdentity(mismatchedUser),
      (error: unknown) => error instanceof AuthBoundaryError && error.code === "SESSION_INVALID",
    );
  });

  it("provisions an internal owner without accepting an owner from the caller", async () => {
    const { client } = fakeClient();
    assert.equal(await ensureApplicationUser(client), "a0000000-0000-0000-0000-000000000001");
  });

  it("treats a tombstoned application identity as an invalid session", async () => {
    const inactiveOwner = fakeClient({
      ownerError: { code: "42501", message: "Account is not active" },
    }).client;
    await assert.rejects(
      ensureApplicationUser(inactiveOwner),
      (error: unknown) => error instanceof AuthBoundaryError && error.code === "SESSION_INVALID",
    );

    const unexpectedFailure = fakeClient({
      ownerError: { code: "42501", message: "permission denied for function ensure_current_user" },
    }).client;
    await assert.rejects(
      ensureApplicationUser(unexpectedFailure),
      (error: unknown) => error instanceof AuthBoundaryError && error.code === "OWNER_PROVISION_FAILED",
    );
  });

  it("revokes only the current device session on ordinary sign out", async () => {
    const { calls, client } = fakeClient();
    await signOutCurrentSession(client);
    assert.equal(calls.signOutScope, "local");
  });

  it("keeps concurrent request identity resolution isolated by client instance", async () => {
    const clientA = fakeClient({ claimsSubject: SUBJECT_A }).client;
    const clientB = fakeClient({ claimsSubject: SUBJECT_B }).client;
    const [identityA, identityB] = await Promise.all([
      readVerifiedSupabaseIdentity(clientA),
      readVerifiedSupabaseIdentity(clientB),
    ]);
    assert.equal(identityA.subject, SUBJECT_A);
    assert.equal(identityB.subject, SUBJECT_B);
  });
});
