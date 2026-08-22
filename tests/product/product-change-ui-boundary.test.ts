import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const panelSource = readFileSync("src/components/product-change-panel.tsx", "utf8");
const actionSource = readFileSync("src/server/lifecycle/actions.ts", "utf8");
const adapterSource = readFileSync("src/server/lifecycle/product-change-adapter.ts", "utf8");
const detailSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");

describe("catalog-backed tracker downgrade UI boundary", () => {
  it("collects only routing id, target product, date, and exact confirmation", () => {
    const controlNames = [
      ...panelSource.matchAll(/<(?:input|textarea|select|button)\b[^>]*\bname="([^"]+)"/g),
    ].map((match) => match[1]);
    assert.deepEqual([...new Set(controlNames)].sort(), [
      "cardId",
      "changedOn",
      "confirmation",
      "targetCardProductId",
    ]);
  });

  it("never collects payment-card, issuer credential, balance, purchase, transaction, owner, fee, currency, or version fields", () => {
    const combined = `${panelSource}\n${actionSource}\n${adapterSource}`.toLowerCase();
    for (const prohibitedInput of [
      'name="owner',
      'name="annualfee',
      'name="currency',
      'name="version',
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
  });

  it("states tracker-only and issuer separation at the decision boundary", () => {
    assert.match(panelSource, /Tracker only/);
    assert.match(panelSource, /cannot request or complete a downgrade with the issuer/);
    assert.match(panelSource, /did not contact the issuer or submit a product change/);
    assert.match(detailSource, /the issuer was not contacted/);
  });

  it("shows explicit unavailable, locked, no-target, eligible, and historical-successor states", () => {
    assert.match(panelSource, /Downgrade tracking is temporarily unavailable/);
    assert.match(panelSource, /locked until the safety review is complete/);
    assert.match(panelSource, /No catalog-backed downgrade targets are available/);
    assert.match(panelSource, /Reviewed target product/);
    assert.match(panelSource, /Historical product-change record/);
    assert.match(panelSource, /Open active successor card/);
  });

  it("requires exact confirmation and server-derived catalog constraints", () => {
    assert.match(panelSource, /pattern="DOWNGRADE IN TRACKER"/);
    assert.match(panelSource, /same issuer, use the same currency, and have an equal-or-lower published annual fee/);
    assert.match(adapterSource, /list_current_user_downgrade_targets/);
    assert.match(adapterSource, /downgrade_current_user_card_in_tracker/);
  });

  it("refreshes portfolio, Use Soon, reminders, both card pages, and redirects to the successor", () => {
    assert.match(actionSource, /revalidatePath\(`\/cards\/\$\{successorId\}`\)/);
    assert.match(actionSource, /revalidatePath\("\/cards"\)/);
    assert.match(actionSource, /revalidatePath\("\/use-soon"\)/);
    assert.match(actionSource, /revalidatePath\("\/reminders"\)/);
    assert.match(actionSource, /redirect\(`\/cards\/\$\{successorId\}\?lifecycle=downgraded`\)/);
  });
});
