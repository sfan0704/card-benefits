import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const panelSource = readFileSync("src/components/card-date-panel.tsx", "utf8");
const actionSource = readFileSync("src/server/portfolio/actions.ts", "utf8");
const adapterSource = readFileSync("src/server/portfolio/manual-card-adapter.ts", "utf8");
const detailSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");

describe("private card date UI boundary", () => {
  it("collects only opening, anniversary, timezone, and routing fields", () => {
    const controlNames = [
      ...panelSource.matchAll(/<(?:input|select)\b[^>]*\bname="([^"]+)"/g),
    ].map((match) => match[1]);
    assert.deepEqual(controlNames.sort(), [
      "anniversaryDay",
      "anniversaryMode",
      "anniversaryMonth",
      "cardId",
      "lifecycleTimezone",
      "openedOn",
    ]);
  });

  it("never accepts owner, payment-card, transaction, balance, or credential data", () => {
    const combined = `${panelSource}\n${actionSource}\n${adapterSource}`.toLowerCase();
    for (const prohibitedInput of [
      'name="owner',
      'name="cardnumber',
      'name="lastfour',
      'name="expiration',
      'name="cvv',
      'name="transaction',
      'name="merchant',
      'name="balance',
      'name="credential',
    ]) {
      assert.equal(combined.includes(prohibitedInput), false, `Found prohibited input ${prohibitedInput}`);
    }
    assert.doesNotMatch(adapterSource, /input_owner|ownerId|owner_id:/);
  });

  it("keeps default and custom anniversary choices explicit", () => {
    assert.match(panelSource, /Same month and day as opening/);
    assert.match(panelSource, /Use custom month and day below/);
    assert.match(panelSource, /statement-confirmed renewal even when the opening date is unknown/);
    assert.doesNotMatch(panelSource, /name="openedOn" required/);
  });

  it("shows unknown, calculated, success, and failure states without guessing issuer data", () => {
    assert.match(detailSource, /Next annual review/);
    assert.match(detailSource, /no issuer date is inferred/);
    assert.match(detailSource, /formatOpenedOn\(card\.nextReviewOn\)/);
    assert.match(detailSource, /datesUpdated/);
    assert.match(detailSource, /invalid-card-dates/);
    assert.match(detailSource, /card-dates-unavailable/);
  });

  it("uses the owner-derived command and refreshes dependent private views", () => {
    assert.match(adapterSource, /rpc\("correct_current_user_card_dates"/);
    assert.match(actionSource, /revalidatePath\("\/cards"\)/);
    assert.match(actionSource, /revalidatePath\("\/use-soon"\)/);
  });
});
