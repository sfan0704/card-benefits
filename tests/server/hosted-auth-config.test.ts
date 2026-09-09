import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseHostedAuthConfig } from "../../src/server/auth/hosted-auth-config.ts";

const validEnvironment = {
  APP_ENV: "preview",
  APP_ORIGIN: "https://preview.card-benefits.example",
  SUPABASE_URL: "https://example-project.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic_test_value",
} as const;

describe("hosted authentication configuration", () => {
  it("accepts an explicit HTTPS preview configuration", () => {
    assert.deepEqual(parseHostedAuthConfig(validEnvironment), {
      appEnvironment: "preview",
      appOrigin: "https://preview.card-benefits.example",
      supabaseUrl: "https://example-project.supabase.co",
      supabasePublishableKey: "sb_publishable_synthetic_test_value",
    });
  });

  it("fails closed outside explicit integration, preview, or production", () => {
    assert.throws(
      () => parseHostedAuthConfig({ ...validEnvironment, APP_ENV: "local" }),
      /APP_ENV=integration, preview, or production/,
    );
    assert.throws(() => parseHostedAuthConfig({ ...validEnvironment, APP_ENV: undefined }), /APP_ENV/);
  });

  it("allows integration auth only on explicitly enabled loopback development origins", () => {
    const integration = {
      APP_ENV: "integration",
      APP_ORIGIN: "http://127.0.0.1:3101",
      SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_PUBLISHABLE_KEY: "eyJlocalAnonKey",
      ALLOW_LOCAL_FULL_STACK_AUTH: "true",
      NODE_ENV: "development",
    } as const;
    assert.equal(parseHostedAuthConfig(integration).appEnvironment, "integration");
    assert.throws(() => parseHostedAuthConfig({ ...integration, ALLOW_LOCAL_FULL_STACK_AUTH: undefined }), /explicit local/);
    assert.throws(() => parseHostedAuthConfig({ ...integration, VERCEL: "1" }), /explicit local/);
    assert.throws(() => parseHostedAuthConfig({ ...integration, NODE_ENV: "production" }), /explicit local/);
    assert.throws(() => parseHostedAuthConfig({ ...integration, APP_ORIGIN: "http://example.test" }), /HTTPS/);
    assert.throws(() => parseHostedAuthConfig({ ...integration, SUPABASE_URL: "http://example.test" }), /HTTPS/);
  });

  it("rejects insecure, path-bearing, or credential-bearing origins", () => {
    assert.throws(() => parseHostedAuthConfig({ ...validEnvironment, APP_ORIGIN: "http://example.test" }), /HTTPS/);
    assert.throws(
      () => parseHostedAuthConfig({ ...validEnvironment, SUPABASE_URL: "https://example.test/auth/v1" }),
      /without a path/,
    );
    assert.throws(
      () => parseHostedAuthConfig({ ...validEnvironment, APP_ORIGIN: "https://user:pass@example.test" }),
      /must not contain credentials/,
    );
  });

  it("accepts only Supabase publishable keys in the publishable-key slot", () => {
    assert.throws(
      () => parseHostedAuthConfig({ ...validEnvironment, SUPABASE_PUBLISHABLE_KEY: "sb_secret_synthetic" }),
      /must use a Supabase publishable key/,
    );
    assert.throws(
      () => parseHostedAuthConfig({ ...validEnvironment, SUPABASE_PUBLISHABLE_KEY: "synthetic_service_role" }),
      /must use a Supabase publishable key/,
    );
  });
});
