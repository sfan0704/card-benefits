import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pageSource = readFileSync("src/app/(product)/best-card/page.tsx", "utf8");
const adapterSource = readFileSync("src/server/best-card/best-card-adapter.ts", "utf8");
const migrationSource = readFileSync("supabase/migrations/20260908000100_owner_scoped_best_card_guidance.sql", "utf8");

describe("Best Card hosted privacy and evidence boundary", () => {
  it("keeps synthetic guidance behind the explicit local-only branch", () => {
    assert.match(pageSource, /process\.env\.APP_ENV === "local"/);
    assert.match(pageSource, /LocalBestCardPreview/);
    assert.match(pageSource, /getBestCardGuidance/);
  });

  it("loads owner-scoped reviewed evidence and preserves fail-closed states", () => {
    for (const requiredCopy of [
      "Compare my cards",
      "No recommendation yet",
      "Complete the missing valuation, cap, or catalog evidence",
      "Every reviewed card is currently ineligible",
      "No reviewed earning rule",
      "cannot guarantee merchant coding",
    ]) {
      assert.equal(pageSource.includes(requiredCopy), true, `Missing hosted Best Card evidence copy: ${requiredCopy}`);
    }
    assert.match(pageSource, /getCurrentUserBestCardRanking/);
    assert.match(adapterSource, /list_current_user_best_card_rules/);
    assert.doesNotMatch(adapterSource, /input_owner|owner_user_id/);
    assert.match(migrationSource, /app_private\.current_owner_id\(\)/);
    assert.match(migrationSource, /where card\.owner_user_id = owner_id/);
  });

  it("accepts only a category, point value, and cap status", () => {
    for (const allowedInput of ['name="category"', 'name="pointValue"', 'name="capStatus"']) {
      assert.equal(pageSource.includes(allowedInput), true, `Missing approved input ${allowedInput}`);
    }
    const lower = pageSource.toLowerCase();
    for (const prohibitedInput of ['name="merchant', 'name="purchase', 'name="amount', 'name="transaction', 'name="receipt']) {
      assert.equal(lower.includes(prohibitedInput), false, `Found prohibited input ${prohibitedInput}`);
    }
    for (const prohibitedStorage of ["merchant", "purchase", "transaction", "balance", "statement", "receipt"]) {
      assert.doesNotMatch(
        migrationSource,
        new RegExp(`create table[^;]+\\b${prohibitedStorage}\\b`, "i"),
        `Best Card schema includes prohibited storage: ${prohibitedStorage}`,
      );
    }
  });
});
