import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const cardsPageSource = readFileSync("src/app/(product)/cards/page.tsx", "utf8");
const settingsPageSource = readFileSync("src/app/(product)/settings/page.tsx", "utf8");

describe("manual card UI boundary", () => {
  it("asks only for the approved private card identity fields", () => {
    const inputNames = [...cardsPageSource.matchAll(/<input\b[^>]*\bname="([^"]+)"/g)]
      .map((match) => match[1]);

    assert.deepEqual(inputNames, ["issuerName", "productName", "nickname", "openedOn"]);
  });

  it("keeps provider discovery disabled until validation is complete", () => {
    assert.doesNotMatch(cardsPageSource, /Connect issuer — unavailable/);
    assert.match(settingsPageSource, /Connect issuer — unavailable/);
    assert.match(settingsPageSource, /disabled/);
  });
});
