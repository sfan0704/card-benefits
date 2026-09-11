import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const portfolioSource = readFileSync("src/app/(product)/cards/page.tsx", "utf8");
const detailSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");
const styles = readFileSync("src/app/globals.css", "utf8");

describe("empty card value emphasis", () => {
  it("removes the permanently unavailable connection CTA", () => {
    assert.doesNotMatch(portfolioSource, /Connect issuer — unavailable/);
    assert.doesNotMatch(portfolioSource, /button-disabled/);
  });

  it("omits an absent nickname from portfolio tiles", () => {
    assert.doesNotMatch(portfolioSource, /No nickname/);
    assert.match(portfolioSource, /card\.nickname \? <p/);
  });

  it("styles absent profile values below populated values", () => {
    assert.match(detailSource, /Nickname not set/);
    assert.match(detailSource, /className=\{card\.openedOn === null \? "unset-value" : "populated-value"\}/);
    assert.match(styles, /\.unset-value[^}]+font-weight: 500/);
    assert.match(styles, /\.populated-value[^}]+font-weight: 800/);
  });
});
