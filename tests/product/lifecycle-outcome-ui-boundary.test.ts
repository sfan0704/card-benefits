import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const panelSource = readFileSync("src/components/lifecycle-outcome-panel.tsx", "utf8");
const actionSource = readFileSync("src/server/lifecycle/actions.ts", "utf8");
const adapterSource = readFileSync("src/server/lifecycle/lifecycle-outcome-adapter.ts", "utf8");
const detailSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");

describe("retention and closure UI privacy boundary", () => {
  it("collects only retention evidence, exact tracker confirmation, dates, and routing id", () => {
    const controlNames = [
      ...panelSource.matchAll(/<(?:input|textarea|select|button)\b[^>]*\bname="([^"]+)"/g),
    ].map((match) => match[1]);
    assert.deepEqual([...new Set(controlNames)].sort(), [
      "cardId",
      "closedOn",
      "confirmation",
      "estimatedValue",
      "expiresOn",
      "offerSummary",
      "offeredOn",
    ]);
  });

  it("never accepts owner, catalog, currency, issuer-action, payment-card, balance, or purchase fields", () => {
    const combined = `${panelSource}\n${actionSource}\n${adapterSource}`.toLowerCase();
    for (const prohibitedInput of [
      'name="owner',
      'name="catalog',
      'name="currency',
      'name="issueraction',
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
    assert.match(panelSource, /Currency came from the confirmed catalog version/);
  });

  it("makes tracker-only behavior and issuer separation unambiguous", () => {
    assert.match(panelSource, /Record what happened—never an issuer action/);
    assert.match(panelSource, /cannot accept an offer, redeem rewards, transfer points, or close the issuer account/);
    assert.match(panelSource, /You must handle any issuer closure separately/);
    assert.match(detailSource, /the issuer was not contacted/);
  });

  it("locks closure until every annual-review warning is resolved", () => {
    assert.match(panelSource, /Closure is locked until the safety review is complete/);
    assert.match(panelSource, /All four annual-review safety checks are resolved/);
    assert.match(panelSource, /points or miles/);
    assert.match(panelSource, /certificates or awards/);
    assert.match(panelSource, /remaining benefits/);
    assert.match(panelSource, /subscriptions or autopay/);
    assert.match(panelSource, /pattern="CLOSE IN TRACKER"/);
  });

  it("hides active mutation panels after a lifecycle outcome", () => {
    assert.match(detailSource, /card\.lifecycleStatus === "active"/);
    assert.match(detailSource, /Active tracking controls are hidden for this lifecycle state/);
    assert.match(panelSource, /Historical evidence is preserved/);
  });

  it("shows unavailable, empty, retained, blocked, closed, success, and failure states", () => {
    assert.match(panelSource, /Lifecycle evidence is temporarily unavailable/);
    assert.match(panelSource, /No retention offer recorded/);
    assert.match(panelSource, /Latest retention evidence/);
    assert.match(panelSource, /Closed in this tracker/);
    assert.match(detailSource, /retentionRecorded/);
    assert.match(detailSource, /lifecycleClosed/);
    assert.match(detailSource, /invalid-retention-offer/);
    assert.match(detailSource, /tracker-closure-blocked/);
  });

  it("uses owner-derived commands and refreshes cards, Use Soon, and reminders", () => {
    assert.match(adapterSource, /get_current_user_card_lifecycle_outcomes/);
    assert.match(adapterSource, /record_current_user_retention_offer/);
    assert.match(adapterSource, /close_current_user_card_in_tracker/);
    assert.match(actionSource, /revalidatePath\("\/cards"\)/);
    assert.match(actionSource, /revalidatePath\("\/use-soon"\)/);
    assert.match(actionSource, /revalidatePath\("\/reminders"\)/);
  });
});
