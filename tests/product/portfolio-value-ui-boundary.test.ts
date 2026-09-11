import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pageSource = readFileSync("src/app/(product)/cards/page.tsx", "utf8");
const styles = readFileSync("src/app/globals.css", "utf8");

describe("portfolio value UI", () => {
  it("loads owner-scoped benefit periods without accepting financial activity", () => {
    assert.match(pageSource, /listCurrentUserCardBenefits\(client, card\.id\)/);
    assert.doesNotMatch(pageSource, /input_owner_id|input_transaction|input_balance|input_merchant/i);
  });

  it("shows live benefits, unclaimed value, and the nearest deadline", () => {
    assert.match(pageSource, /Live benefits/);
    assert.match(pageSource, /Unclaimed value/);
    assert.match(pageSource, /Nearest deadline/);
    assert.match(pageSource, /remainingAmount \?\? benefit\.allowance/);
  });

  it("distinguishes reviewed cards from unmatched cards", () => {
    assert.match(pageSource, /Benefits active/);
    assert.match(pageSource, /Reviewed catalog match/);
    assert.match(pageSource, /Setup needed/);
    assert.match(pageSource, /Product not matched/);
  });

  it("uses a denser portfolio tile", () => {
    assert.match(styles, /\.portfolio-card \{[^}]*min-height: 275px/);
    assert.match(styles, /\.portfolio-card h2 \{[^}]*margin: 24px/);
  });
});
