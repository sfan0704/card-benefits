import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const detailPageSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");
const benefitListSource = readFileSync("src/components/manual-benefit-list.tsx", "utf8");
const actionSource = readFileSync("src/server/benefits/actions.ts", "utf8");

describe("manual benefit usage UI boundary", () => {
  it("collects only a return card id, benefit period id, and cumulative total", () => {
    const inputNames = [...benefitListSource.matchAll(/<input\b[^>]*\bname="([^"]+)"/g)]
      .map((match) => match[1]);

    assert.deepEqual(inputNames, ["cardId", "benefitPeriodId", "reportedTotal"]);
  });

  it("does not ask for transactions, merchants, balances, or payment-card data", () => {
    const combined = `${detailPageSource}\n${benefitListSource}\n${actionSource}`.toLowerCase();
    for (const prohibitedInput of [
      'name="transaction',
      'name="merchant',
      'name="balance',
      'name="cardnumber',
      'name="lastfour',
      'name="expiration',
      'name="cvv',
      'name="account',
      'name="owner',
    ]) {
      assert.equal(combined.includes(prohibitedInput), false, `Found prohibited input ${prohibitedInput}`);
    }
    assert.match(benefitListSource, /cumulative/i);
    assert.match(benefitListSource, /Do not enter purchases or merchants/);
  });

  it("preserves explicit success, invalid, unavailable, and empty states", () => {
    assert.match(detailPageSource, /firstValue\(query\.usage\) === "updated"/);
    assert.match(detailPageSource, /invalid-benefit-total/);
    assert.match(benefitListSource, /Benefits temporarily unavailable/);
    assert.match(benefitListSource, /No active reviewed benefits are attached yet/);
  });
});
