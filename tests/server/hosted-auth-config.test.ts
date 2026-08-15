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

  it("fails closed outside explicit preview or production", () => {
    assert.throws(
      () => parseHostedAuthConfig({ ...validEnvironment, APP_ENV: "local" }),
      /APP_ENV=preview or APP_ENV=production/,
    );
    assert.throws(() => parseHostedAuthConfig({ ...validEnvironment, APP_ENV: undefined }), /APP_ENV/);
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
