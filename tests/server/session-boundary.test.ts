import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createLocalSyntheticIdentityProvider,
  projectAuth0SessionClaims,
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

  it("projects only the Auth0 issuer and stable subject needed for owner mapping", () => {
    const identity = projectAuth0SessionClaims({
      iss: "https://card-benefits-dev.us.auth0.com/",
      sub: "auth0|synthetic-user",
    });

    assert.deepEqual(identity, {
      issuer: "https://card-benefits-dev.us.auth0.com/",
      subject: "auth0|synthetic-user",
      authenticationMethod: "auth0",
    });
    assert.equal("email" in identity, false);
    assert.equal("name" in identity, false);
  });

  it("rejects malformed or insecure Auth0 claims", () => {
    assert.throws(() => projectAuth0SessionClaims({ iss: "http://issuer.example/", sub: "auth0|user" }), /must use HTTPS/);
    assert.throws(() => projectAuth0SessionClaims({ iss: "not-a-url", sub: "auth0|user" }), /absolute URL/);
    assert.throws(() => projectAuth0SessionClaims({ iss: "https://issuer.example/", sub: " " }), /missing issuer or subject/);
  });
});
