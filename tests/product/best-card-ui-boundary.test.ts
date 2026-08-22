import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pageSource = readFileSync("src/app/(product)/best-card/page.tsx", "utf8");

describe("Best Card hosted evidence boundary", () => {
  it("keeps synthetic guidance behind the explicit local-only branch", () => {
    assert.match(pageSource, /process\.env\.APP_ENV !== "local"/);
    assert.match(pageSource, /return <HostedBestCardUnavailable \/>/);
    assert.match(pageSource, /LocalBestCardPreview/);
    assert.match(pageSource, /getBestCardGuidance/);
  });

  it("withholds hosted advice until catalog and owner evidence exist", () => {
    for (const requiredCopy of [
      "No recommendation until the evidence is complete.",
      "Recommendation withheld",
      "Best Card recommendation is not available in the hosted MVP.",
      "will not reuse sample cards",
      "will not retain a purchase, amount, receipt, or transaction",
    ]) {
      assert.equal(pageSource.includes(requiredCopy), true, `Missing fail-closed Best Card copy: ${requiredCopy}`);
    }
  });

  it("contains no hosted form for merchants, purchases, amounts, or transaction data", () => {
    const lower = pageSource.toLowerCase();
    for (const prohibitedInput of ['name="merchant', 'name="purchase', 'name="amount', 'name="transaction', 'name="receipt']) {
      assert.equal(lower.includes(prohibitedInput), false, `Found prohibited input ${prohibitedInput}`);
    }
  });
});
