import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const component = readFileSync("src/components/usage-provenance-pill.tsx", "utf8");
const styles = readFileSync("src/app/globals.css", "utf8");
const model = readFileSync("src/domain/benefits/usage-provenance.ts", "utf8");
const decision = readFileSync("docs/canonical-data-model.md", "utf8");

describe("usage provenance UI and decision boundary", () => {
  it("models and labels all three sources as distinct values", () => {
    for (const source of ["issuer_reported", "user_reported", "transaction_inferred"]) assert.match(model, new RegExp(source));
    assert.match(component, /Issuer reported/);
    assert.match(component, /You reported/);
    assert.match(component, /Estimated from activity/);
  });

  it("gives issuer reports a direct style and inference an estimated style", () => {
    assert.match(styles, /provenance-issuer-reported/);
    assert.match(styles, /provenance-transaction-inferred[^}]*border-style: dashed/);
  });

  it("documents precedence, conflicts, freshness, and the transaction-free gate", () => {
    assert.match(decision, /issuer-reported wins over user-reported, which wins over transaction-inferred/);
    assert.match(decision, /requires acknowledgement/);
    assert.match(decision, /not freshness-exempt/);
    assert.match(decision, /do not expose an ingestion API or authorize transaction access/);
  });
});
