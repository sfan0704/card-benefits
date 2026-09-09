import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";

const config = readFileSync("supabase/config.toml", "utf8");
const preflight = readFileSync("supabase/tests/preflight/hosted_migration_state.sql", "utf8");

describe("Supabase migration promotion boundary", () => {
  it("keeps hosted seed data disabled and private schemas out of the Data API", () => {
    assert.match(config, /schemas = \["app", "catalog"\]/);
    assert.match(config, /\[db\.seed\][\s\S]*?enabled = false/);
    assert.doesNotMatch(config, /schemas\s*=\s*\[[^\]]*(?:app_private|connector_private|audit)/);
  });

  it("contains no remote project reference, URL, or secret-shaped configuration", () => {
    for (const prohibited of [
      "mhppghkxnalfoispkija",
      "atgnooivdbdrihxwfelf",
      "supabase.co",
      "DATABASE_URL",
      "ACCESS_TOKEN",
      "DB_PASSWORD",
    ]) {
      assert.equal(config.includes(prohibited), false, `config contains prohibited text: ${prohibited}`);
    }
  });

  it("uses unique, ordered Supabase migration filenames with transaction boundaries", () => {
    const migrations = readdirSync("supabase/migrations")
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const versions = migrations.map((name) => {
      assert.match(name, /^(\d{14})_[a-z0-9_]+\.sql$/);
      return name.slice(0, 14);
    });

    assert.equal(new Set(versions).size, versions.length);
    assert.deepEqual(versions, [...versions].sort());

    for (const name of migrations) {
      const sql = readFileSync(`supabase/migrations/${name}`, "utf8").trim();
      assert.match(sql, /^begin;/i, `${name} must begin a transaction`);
      assert.match(sql, /commit;$/i, `${name} must commit its transaction`);
    }
  });

  it("makes the hosted fingerprint preflight read-only and baseline-strict", () => {
    assert.match(preflight, /begin transaction read only;/i);
    assert.match(preflight, /Schema does not match migration 20260803000100/);
    assert.match(preflight, /Schema does not match migration 20260803000200/);
    assert.match(preflight, /Schema does not match migration 20260803000300/);
    assert.match(preflight, /20260822000500/);
    assert.match(preflight, /app\.card_product_change_events/);
    assert.match(preflight, /20260822000600/);
    assert.match(preflight, /app\.reminder_delivery_events/);
    assert.match(preflight, /20260822000700/);
    assert.match(preflight, /app_private\.account_deletion_owner_id/);
    assert.doesNotMatch(preflight, /\b(?:insert|update|delete|alter|create|drop|truncate)\b/i);
  });
});
