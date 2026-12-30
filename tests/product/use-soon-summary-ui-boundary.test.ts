import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pageSource = readFileSync("src/app/(product)/use-soon/page.tsx", "utf8");
const styles = readFileSync("src/app/globals.css", "utf8");

describe("compact Use Soon summary", () => {
  it("replaces the overlapping metric strip with one value and one date", () => {
    assert.doesNotMatch(pageSource, /<section className="metric-strip"/);
    assert.match(pageSource, /Remaining based on current reports/);
    assert.match(pageSource, /Nearest use deadline/);
    assert.match(pageSource, /dashboard\.reportedUsdSubtotal/);
    assert.match(pageSource, /dashboard\.nearestDeadline/);
  });

  it("displays an absent subtotal separately from a decimal amount", () => {
    assert.match(pageSource, /dashboard\.reportedUsdSubtotal === null \? "No current totals" : formatUsd/);
  });

  it("uses a compact phone layout so the queue starts earlier", () => {
    assert.match(styles, /\.use-soon-page \{ gap: 14px; \}/);
    assert.match(styles, /\.use-soon-page \.page-header h1/);
    assert.match(styles, /\.use-soon-summary/);
  });
});
