import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const detailPageSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");
const benefitListSource = readFileSync("src/components/manual-benefit-list.tsx", "utf8");
const usageControlSource = readFileSync("src/components/benefit-usage-control.tsx", "utf8");
const actionSource = readFileSync("src/server/benefits/actions.ts", "utf8");

describe("manual benefit usage UI boundary", () => {
  it("collects only routing ids, a cumulative total, and explicit benefit states", () => {
    const controlNames = [
      ...`${benefitListSource}\n${usageControlSource}`.matchAll(/<(?:input|button)\b[^>]*\bname="([^"]+)"/g),
    ].map((match) => match[1]);

    assert.deepEqual(
      [...new Set(controlNames)].sort(),
      ["attentionState", "benefitPeriodId", "cardId", "enrollmentState", "reportedTotal", "returnTo"],
    );
  });

  it("does not ask for transactions, merchants, balances, or payment-card data", () => {
    const combined = `${detailPageSource}\n${benefitListSource}\n${usageControlSource}\n${actionSource}`.toLowerCase();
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
    assert.match(usageControlSource, /cumulative/i);
    assert.match(usageControlSource, /not a purchase or merchant/);
    assert.match(actionSource, /setCurrentUserBenefitEnrollment/);
    assert.match(actionSource, /setCurrentUserBenefitAttentionState/);
  });

  it("preserves explicit success, invalid, unavailable, and empty states", () => {
    assert.match(detailPageSource, /firstValue\(query\.usage\) === "updated"/);
    assert.match(detailPageSource, /invalid-benefit-total/);
    assert.match(detailPageSource, /invalid-benefit-state/);
    assert.match(detailPageSource, /firstValue\(query\.enrollment\) === "updated"/);
    assert.match(detailPageSource, /firstValue\(query\.benefit\) === "updated"/);
    assert.match(benefitListSource, /Benefits temporarily unavailable/);
    assert.match(benefitListSource, /No active reviewed benefits are attached yet/);
    assert.match(benefitListSource, /Enrollment unknown/);
    assert.match(benefitListSource, /Restore active tracking/);
  });
});
