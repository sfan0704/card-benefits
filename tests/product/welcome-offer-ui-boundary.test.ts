import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const panelSource = readFileSync("src/components/welcome-offer-panel.tsx", "utf8");
const actionSource = readFileSync("src/server/lifecycle/actions.ts", "utf8");
const adapterSource = readFileSync("src/server/lifecycle/welcome-offer-adapter.ts", "utf8");
const detailSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");

describe("welcome-offer UI privacy boundary", () => {
  it("collects only offer terms, a cumulative total, explicit states, and routing ids", () => {
    const controlNames = [
      ...panelSource.matchAll(/<(?:input|select|button)\b[^>]*\bname="([^"]+)"/g),
    ].map((match) => match[1]);
    assert.deepEqual([...new Set(controlNames)].sort(), [
      "cardId",
      "deadline",
      "reportedTotal",
      "rewardAmount",
      "rewardUnit",
      "spendTarget",
      "startsOn",
      "timezone",
      "welcomeOfferId",
      "welcomeState",
    ]);
  });

  it("never accepts payment-card, issuer-credential, purchase, merchant, or transaction inputs", () => {
    const combined = `${panelSource}\n${actionSource}\n${adapterSource}`.toLowerCase();
    for (const prohibitedInput of [
      'name="owner',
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
    assert.match(panelSource, /one cumulative qualifying amount/i);
    assert.match(panelSource, /Purchases, merchants, and transaction history are never collected/);
    assert.doesNotMatch(adapterSource, /input_owner|ownerId|owner_id:/);
  });

  it("keeps first-year reward value separate and never makes an issuer or financial decision", () => {
    assert.match(panelSource, /First-year value · separate from recurring benefits/);
    assert.match(panelSource, /does not make an issuer request or financial decision/);
    assert.doesNotMatch(panelSource, /recommend(?:ation)?|you should (?:keep|close|downgrade)/i);
  });

  it("preserves explicit empty, unavailable, success, invalid, expired, and cancelled states", () => {
    assert.match(panelSource, /Track a welcome offer/);
    assert.match(panelSource, /Welcome offer temporarily unavailable/);
    assert.match(panelSource, /Deadline passed/);
    assert.match(panelSource, /Cancelled/);
    assert.match(detailSource, /welcomeUpdate === "terms-corrected"/);
    assert.match(detailSource, /invalid-welcome-offer/);
    assert.match(detailSource, /welcome-offer-unavailable/);
  });

  it("uses only owner-derived database commands and refreshes card and attention views", () => {
    for (const command of [
      "create_current_user_welcome_offer",
      "correct_current_user_welcome_offer_terms",
      "set_current_user_welcome_offer_total",
      "set_current_user_welcome_offer_state",
      "get_current_user_card_welcome_offer",
    ]) {
      assert.match(adapterSource, new RegExp(command));
    }
    assert.match(actionSource, /revalidatePath\("\/use-soon"\)/);
  });
});
