import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  getBestCardGuidance,
  getSampleCard,
  normalizeBestCardCategory,
  samplePrivatePortfolio,
} from "../../src/server/view-models/sample-private-portfolio.ts";

describe("transaction-free private shell view models", () => {
  it("never serializes prohibited financial-account or purchase-history fields", () => {
    const serialized = JSON.stringify(samplePrivatePortfolio);
    for (const prohibited of [
      "transaction",
      "merchant",
      "balance",
      "payment",
      "creditLimit",
      "cardNumber",
      "lastFour",
      "securityCode",
      "accessToken",
    ]) {
      assert.equal(serialized.includes(`\"${prohibited}\"`), false, `serialized prohibited field: ${prohibited}`);
    }
  });

  it("keeps unknown benefit use separate from a confirmed zero", () => {
    const card = getSampleCard("example-premium-travel");
    const unknown = card?.benefits.find(({ id }) => id === "airline");
    assert.equal(unknown?.knowledge, "unknown");
    assert.equal(unknown?.progressPercent, null);
    assert.match(unknown?.remainingLabel ?? "", /unknown/i);
  });

  it("withholds stale Best Card guidance and does not invent unknown categories", () => {
    assert.equal(normalizeBestCardCategory("not-reviewed"), "dining");
    const guidance = getBestCardGuidance("travel");
    assert.equal(guidance.cardName, null);
    assert.match(guidance.earningLabel, /withheld/i);
  });

  it("returns null for a card outside the private portfolio", () => {
    assert.equal(getSampleCard("not-owned"), null);
  });
});
