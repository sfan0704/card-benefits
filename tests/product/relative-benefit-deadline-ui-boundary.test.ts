import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const listSource = readFileSync("src/components/manual-benefit-list.tsx", "utf8");
const pageSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");
const styles = readFileSync("src/app/globals.css", "utf8");

describe("relative benefit deadlines", () => {
  it("uses the same UTC plain-date source as Use Soon", () => {
    assert.match(pageSource, /function utcToday\(\)/);
    assert.match(pageSource, /asOf=\{utcToday\(\)\}/);
    assert.match(listSource, /differenceInDays\(addDays\(period\.endsOn, -1\), asOf\)/);
  });

  it("keeps the exact period boundary and adds readable time remaining", () => {
    assert.match(listSource, /formatPeriod\(benefit\)/);
    assert.match(listSource, /Due today/);
    assert.match(listSource, /1 day left/);
    assert.match(listSource, /days left/);
  });

  it("visually distinguishes deadlines inside thirty days", () => {
    assert.match(listSource, /near: days <= 30/);
    assert.match(listSource, /deadline-status-near/);
    assert.match(styles, /\.deadline-status-near[^}]+background: #fff0dc/);
  });
});
