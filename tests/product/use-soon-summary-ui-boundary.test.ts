import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pageSource = readFileSync("src/app/(product)/use-soon/page.tsx", "utf8");
const adapterSource = readFileSync("src/server/use-soon/use-soon-adapter.ts", "utf8");
const styles = readFileSync("src/app/globals.css", "utf8");

describe("compact Use Soon summary", () => {
  it("replaces the overlapping metric strip with one value and one date", () => {
    assert.doesNotMatch(pageSource, /<section className="metric-strip"/);
    assert.match(pageSource, /Unclaimed benefit value/);
    assert.match(pageSource, /Nearest deadline/);
    assert.match(pageSource, /dashboard\.unclaimedUsdTotal/);
    assert.match(pageSource, /dashboard\.nearestDeadline/);
  });

  it("aggregates only USD face value while preserving unknown uncertainty", () => {
    assert.match(adapterSource, /benefit\.unit === "currency" && benefit\.currency === "USD"/);
    assert.match(adapterSource, /benefit\.remainingAmount \?\? benefit\.allowance/);
    assert.match(pageSource, /unknown usage is included at full allowance/);
  });

  it("uses a compact phone layout so the queue starts earlier", () => {
    assert.match(styles, /\.use-soon-page \{ gap: 14px; \}/);
    assert.match(styles, /\.use-soon-page \.page-header h1/);
    assert.match(styles, /\.use-soon-summary/);
  });
});
