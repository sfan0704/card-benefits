import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const panelSource = readFileSync("src/components/annual-review-panel.tsx", "utf8");
const actionSource = readFileSync("src/server/lifecycle/actions.ts", "utf8");
const adapterSource = readFileSync("src/server/lifecycle/annual-review-adapter.ts", "utf8");
const detailSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");

describe("annual-review UI privacy and decision boundary", () => {
  it("collects only separate estimates, checklist evidence, a date, note, and routing id", () => {
    const controlNames = [
      ...panelSource.matchAll(/<(?:input|textarea|select|button)\b[^>]*\bname="([^"]+)"/g),
    ].map((match) => match[1]);
    assert.deepEqual([...new Set(controlNames)].sort(), [
      "benefitsReviewed",
      "cardId",
      "certificatesReviewed",
      "expectedRecurringValue",
      "firstYearOnlyValue",
      "note",
      "oneTimeCurrentYearValue",
      "pointsReviewed",
      "realizedRecurringValue",
      "reviewOn",
      "subscriptionsReviewed",
    ]);
  });

  it("never accepts fees, catalog evidence, owner ids, payment-card data, or purchase history", () => {
    const combined = `${panelSource}\n${actionSource}\n${adapterSource}`.toLowerCase();
    for (const prohibitedInput of [
      'name="owner',
      'name="annualfee',
      'name="catalog',
      'name="cardnumber',
      'name="lastfour',
      'name="expiration',
      'name="cvv',
      'name="credential',
      'name="balance',
      'name="purchase',
      'name="merchant',
      'name="transaction',
    ]) {
      assert.equal(combined.includes(prohibitedInput), false, `Found prohibited input ${prohibitedInput}`);
    }
    assert.doesNotMatch(adapterSource, /input_owner|ownerId|owner_id:/);
    assert.match(panelSource, /fee and catalog face value come from the confirmed product version/i);
  });

  it("keeps recurring, first-year-only, and one-time values visibly separate", () => {
    assert.match(panelSource, /Expected recurring value/);
    assert.match(panelSource, /Realized recurring value/);
    assert.match(panelSource, /First-year-only value/);
    assert.match(panelSource, /One-time current-year value/);
    assert.match(panelSource, /Excluded from recurring comparison/);
  });

  it("keeps all four safety warnings explicit until reviewed", () => {
    assert.match(panelSource, /Transfer or redeem points/);
    assert.match(panelSource, /unused certificates/);
    assert.match(panelSource, /remaining benefit periods/);
    assert.match(panelSource, /subscriptions and autopay/i);
  });

  it("records evidence without making or initiating a card decision", () => {
    assert.match(panelSource, /does not recommend or initiate an issuer action/);
    assert.match(panelSource, /will not contact the issuer or choose an outcome/);
    assert.doesNotMatch(panelSource, /name="(?:decision|outcome|keep|close|downgrade|retention)/i);
    assert.doesNotMatch(panelSource, /<button[^>]*>\s*(?:Keep|Close|Downgrade|Request retention)/i);
  });

  it("shows unavailable, not-ready, empty, latest-history, success, and failure states", () => {
    assert.match(panelSource, /Review evidence is temporarily unavailable/);
    assert.match(panelSource, /Confirm the exact card product first/);
    assert.match(panelSource, /No annual review recorded yet/);
    assert.match(panelSource, /append-only/);
    assert.match(detailSource, /annualReviewRecorded/);
    assert.match(detailSource, /invalid-annual-review/);
    assert.match(detailSource, /annual-review-unavailable/);
  });

  it("uses owner-derived database commands and refreshes dependent views", () => {
    assert.match(adapterSource, /get_current_user_card_annual_review/);
    assert.match(adapterSource, /record_current_user_annual_review/);
    assert.match(actionSource, /revalidatePath\("\/use-soon"\)/);
    assert.match(actionSource, /revalidatePath\("\/reminders"\)/);
  });
});
