import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pageSource = readFileSync("src/app/(product)/use-soon/page.tsx", "utf8");
const adapterSource = readFileSync("src/server/use-soon/use-soon-adapter.ts", "utf8");
const modelSource = readFileSync("src/server/view-models/use-soon.ts", "utf8");

describe("owner-scoped Use Soon UI boundary", () => {
  it("uses owner-scoped hosted data and preserves only the local synthetic preview", () => {
    assert.match(pageSource, /process\.env\.APP_ENV === "local"/);
    assert.match(pageSource, /listCurrentUserUseSoonBenefits/);
    assert.match(adapterSource, /rpc\("list_current_user_use_soon_benefits"\)/);
    assert.doesNotMatch(adapterSource, /input_owner|ownerId|owner_id:/);
  });

  it("contains no purchase, balance, account, credential, or payment-card input", () => {
    const combined = `${pageSource}\n${adapterSource}`.toLowerCase();
    for (const prohibitedInput of [
      'name="transaction',
      'name="merchant',
      'name="balance',
      'name="account',
      'name="cardnumber',
      'name="lastfour',
      'name="expiration',
      'name="cvv',
      'name="credential',
    ]) {
      assert.equal(combined.includes(prohibitedInput), false, `Found prohibited input ${prohibitedInput}`);
    }
    assert.match(pageSource, /Still correct/);
    assert.match(pageSource, /reconfirmBenefitUsageReport/);
    assert.doesNotMatch(pageSource, /name="(?:transaction|merchant|balance|account|cardnumber|lastfour|expiration|cvv|credential)/i);
  });

  it("makes unknown, empty, stale, and unavailable states explicit", () => {
    assert.match(modelSource, /Usage unknown/);
    assert.match(modelSource, /Catalog terms need review/);
    assert.match(pageSource, /Nothing needs attention right now/);
    assert.match(pageSource, /Benefit attention is temporarily unavailable/);
    assert.match(pageSource, /No portfolio details were disclosed/);
    assert.match(modelSource, /Enrollment status unknown/);
    assert.match(pageSource, /Review catalog terms first/);
    assert.match(pageSource, /Are these usage totals still right/);
  });
});
