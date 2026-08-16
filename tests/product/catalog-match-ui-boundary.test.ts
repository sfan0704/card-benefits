import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const panelSource = readFileSync("src/components/catalog-match-panel.tsx", "utf8");
const actionSource = readFileSync("src/server/catalog/actions.ts", "utf8");
const adapterSource = readFileSync("src/server/catalog/catalog-match-adapter.ts", "utf8");
const detailSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");

describe("catalog match UI privacy boundary", () => {
  it("requires an explicit product confirmation and refreshes dependent owner views", () => {
    assert.match(panelSource, /Confirm the exact product/);
    assert.match(panelSource, /Nothing is selected automatically/);
    assert.match(panelSource, /confirmCatalogCardProduct/);
    assert.match(actionSource, /revalidatePath\("\/cards"\)/);
    assert.match(actionSource, /revalidatePath\("\/use-soon"\)/);
    assert.match(detailSource, /Product confirmed/);
  });

  it("calls only owner-derived commands and never accepts an owner identifier", () => {
    assert.match(adapterSource, /rpc\("list_supported_card_products"\)/);
    assert.match(adapterSource, /rpc\("get_current_user_card_catalog_status"/);
    assert.match(adapterSource, /rpc\("confirm_current_user_card_product"/);
    assert.doesNotMatch(adapterSource, /input_owner|ownerId|owner_id:/);
  });

  it("contains no payment-card, credential, balance, purchase, or transaction input", () => {
    const combined = `${panelSource}\n${actionSource}`.toLowerCase();
    for (const prohibitedInput of [
      'name="cardnumber',
      'name="lastfour',
      'name="expiration',
      'name="cvv',
      'name="credential',
      'name="balance',
      'name="purchase',
      'name="transaction',
      'name="merchant',
    ]) {
      assert.equal(combined.includes(prohibitedInput), false, `Found prohibited input ${prohibitedInput}`);
    }
  });

  it("keeps unsupported, stale, synthetic, unmatched, and unavailable states explicit", () => {
    assert.match(panelSource, /Opening date required/);
    assert.match(panelSource, /Statement-cycle date required/);
    assert.match(panelSource, /Last-use date required/);
    assert.match(panelSource, /Review due/);
    assert.match(panelSource, /Synthetic test catalog item/);
    assert.match(panelSource, /This card stays unmatched/);
    assert.match(panelSource, /Catalog temporarily unavailable/);
  });

  it("labels catalog fees and coverage as published rather than account-specific or exhaustive", () => {
    assert.match(panelSource, /Published annual fee/);
    assert.match(panelSource, /not every card feature/);
    assert.match(panelSource, /account-specific term/);
    assert.match(panelSource, /Verify current issuer terms/);
  });
});
