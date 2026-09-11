import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pageSource = readFileSync("src/app/(product)/cards/[cardId]/page.tsx", "utf8");
const styles = readFileSync("src/app/globals.css", "utf8");

describe("benefit-first card page", () => {
  it("renders active benefits before administration", () => {
    const benefits = pageSource.lastIndexOf("<ManualBenefitList");
    const administration = pageSource.lastIndexOf('<details className="card-administration"');
    assert.ok(benefits > 0);
    assert.ok(administration > benefits);
  });

  it("keeps every administrative surface one disclosure away", () => {
    for (const panel of [
      "<CardDatePanel",
      "<CatalogMatchPanel",
      "<WelcomeOfferPanel",
      "<AnnualReviewPanel",
      "<LifecycleOutcomePanel",
      "<ProductChangePanel",
    ]) {
      assert.ok(pageSource.indexOf(panel) > pageSource.indexOf('<details className="card-administration"'));
    }
    assert.match(styles, /\.card-administration-content/);
  });

  it("opens administration after administrative deep-link outcomes", () => {
    assert.match(pageSource, /const administrativeUpdate/);
    assert.match(pageSource, /open=\{administrativeUpdate\}/);
    assert.match(pageSource, /welcomeUpdate !== undefined/);
    assert.match(pageSource, /catalogConfirmed/);
  });
});
