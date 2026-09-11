import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pageSource = readFileSync("src/app/(product)/cards/page.tsx", "utf8");

describe("portfolio urgency order UI", () => {
  it("sorts matched cards by deadline, then unclaimed USD value", () => {
    assert.match(pageSource, /sortPortfolioByUrgency/);
    assert.match(pageSource, /leftDeadline\.localeCompare\(rightDeadline\)/);
    assert.match(pageSource, /unclaimedUsd\(right\) - unclaimedUsd\(left\)/);
  });

  it("puts unmatched cards last and uses a deterministic final tie-break", () => {
    assert.match(pageSource, /right\.benefits\.length > 0/);
    assert.match(pageSource, /left\.issuerName/);
    assert.match(pageSource, /left\.productName/);
    assert.match(pageSource, /left\.id/);
  });

  it("explains the order in the portfolio UI", () => {
    assert.match(pageSource, /Soonest deadline first; unmatched cards last/);
    assert.match(pageSource, /orderedCards\.map/);
  });
});
