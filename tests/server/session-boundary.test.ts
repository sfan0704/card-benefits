import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createLocalSyntheticIdentityProvider,
  projectSupabaseSessionClaims,
} from "../../src/server/auth/session-boundary.ts";

describe("server session boundary", () => {
  it("requires explicit local-only synthetic auth", async () => {
    const provider = createLocalSyntheticIdentityProvider({
      APP_ENV: "local",
      ALLOW_LOCAL_SYNTHETIC_AUTH: "true",
      NODE_ENV: "development",
    });

    assert.deepEqual(await provider.requireIdentity(), {
      issuer: "urn:card-benefits:local-development",
      subject: "local|developer",
      authenticationMethod: "local_synthetic",
    });
  });

  it("refuses synthetic auth in production, CI, preview, or Vercel", () => {
    assert.throws(
      () => createLocalSyntheticIdentityProvider({ APP_ENV: "production", ALLOW_LOCAL_SYNTHETIC_AUTH: "true" }),
      /only when APP_ENV=local/,
    );
    assert.throws(
      () => createLocalSyntheticIdentityProvider({ APP_ENV: "preview", ALLOW_LOCAL_SYNTHETIC_AUTH: "true" }),
      /only when APP_ENV=local/,
    );
    assert.throws(
      () => createLocalSyntheticIdentityProvider({ APP_ENV: "local", ALLOW_LOCAL_SYNTHETIC_AUTH: "true", CI: "true" }),
      /forbidden/,
    );
    assert.throws(
      () => createLocalSyntheticIdentityProvider({ APP_ENV: "local", ALLOW_LOCAL_SYNTHETIC_AUTH: "true", VERCEL: "1" }),
      /forbidden/,
    );
    assert.throws(
      () =>
        createLocalSyntheticIdentityProvider({
          APP_ENV: "local",
          ALLOW_LOCAL_SYNTHETIC_AUTH: "true",
          NODE_ENV: "production",
        }),
      /forbidden/,
    );
  });

  it("refuses implicit opt-in and identifying local subjects", () => {
    assert.throws(() => createLocalSyntheticIdentityProvider({ APP_ENV: "local" }), /explicit local opt-in/);
    assert.throws(
      () =>
        createLocalSyntheticIdentityProvider({
          APP_ENV: "local",
          ALLOW_LOCAL_SYNTHETIC_AUTH: "true",
          LOCAL_SYNTHETIC_SUBJECT: "person@example.com",
        }),
      /non-identifying local subject/,
    );
  });

  it("projects only the Supabase issuer and stable subject needed for owner mapping", () => {
    const identity = projectSupabaseSessionClaims({
      iss: "https://example-project.supabase.co/auth/v1",
      sub: "10000000-0000-4000-8000-000000000001",
    });

    assert.deepEqual(identity, {
      issuer: "https://example-project.supabase.co/auth/v1",
      subject: "10000000-0000-4000-8000-000000000001",
      authenticationMethod: "supabase_auth",
    });
    assert.equal("email" in identity, false);
    assert.equal("name" in identity, false);
  });

  it("rejects malformed or insecure Supabase claims", () => {
    const subject = "10000000-0000-4000-8000-000000000001";
    assert.throws(() => projectSupabaseSessionClaims({ iss: "http://issuer.example/", sub: subject }), /must use HTTPS/);
    assert.throws(() => projectSupabaseSessionClaims({ iss: "not-a-url", sub: subject }), /absolute URL/);
    assert.throws(() => projectSupabaseSessionClaims({ iss: "https://issuer.example/", sub: " " }), /missing issuer or subject/);
    assert.throws(
      () => projectSupabaseSessionClaims({ iss: "https://issuer.example/", sub: "not-a-uuid" }),
      /subject must be a UUID/,
    );
  });

  it("accepts an HTTP issuer only when explicitly limited to loopback integration", () => {
    const subject = "10000000-0000-4000-8000-000000000001";
    assert.equal(
      projectSupabaseSessionClaims({ iss: "http://127.0.0.1:54321/auth/v1", sub: subject }, true).subject,
      subject,
    );
    assert.throws(
      () => projectSupabaseSessionClaims({ iss: "http://127.0.0.1:54321/auth/v1", sub: subject }),
      /must use HTTPS/,
    );
    assert.throws(
      () => projectSupabaseSessionClaims({ iss: "http://attacker.example/auth/v1", sub: subject }, true),
      /must use HTTPS/,
    );
  });
});
