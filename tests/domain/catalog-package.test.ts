import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  assertCatalogPackagePublishable,
  validateCatalogPackage,
} from "../../src/catalog/validate-package.ts";

const fixturePath = new URL("../../catalog/products/example-rewards-card.json", import.meta.url);
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as unknown;

function cloneFixture(): Record<string, unknown> {
  return structuredClone(fixture) as Record<string, unknown>;
}

describe("catalog package validation", () => {
  it("validates and normalizes the complete synthetic catalog fixture", () => {
    const result = validateCatalogPackage(fixture);

    assert.equal(result.product.annualFee, "95");
    assert.equal(result.product.benefits[0]?.allowance, "25");
    assert.equal(result.product.benefits[0]?.schedule.kind, "calendar_month");
  });

  it("rejects unknown fields at every trust boundary", () => {
    const changed = cloneFixture();
    changed.transactions = [];

    assert.throws(() => validateCatalogPackage(changed), /unknown fields: transactions/);
  });

  it("rejects missing or dangling citations", () => {
    const changed = cloneFixture();
    const product = changed.product as Record<string, unknown>;
    product.citations = [{
      sourceId: "missing-source",
      locator: "Product section",
      claimSummary: "Supports the product assertion.",
    }];

    assert.throws(() => validateCatalogPackage(changed), /references unknown source/);
  });

  it("requires field-level evidence rather than source-only links", () => {
    const changed = cloneFixture();
    const product = changed.product as Record<string, unknown>;
    product.citations = [];

    assert.throws(() => validateCatalogPackage(changed), /at least one citation/);

    const missingLocator = cloneFixture();
    const missingLocatorProduct = missingLocator.product as Record<string, unknown>;
    missingLocatorProduct.citations = [{
      sourceId: "synthetic-source",
      locator: "",
      claimSummary: "Supports the product assertion.",
    }];

    assert.throws(() => validateCatalogPackage(missingLocator), /locator must be a non-empty string/);
  });

  it("requires appropriate currency and schedule details", () => {
    const badCurrency = cloneFixture();
    const benefit = ((badCurrency.product as Record<string, unknown>).benefits as Array<Record<string, unknown>>)[0];
    if (!benefit) throw new Error("Fixture requires a benefit");
    benefit.currency = null;
    assert.throws(() => validateCatalogPackage(badCurrency), /ISO currency/);

    const badWindow = cloneFixture();
    const rolling = ((badWindow.product as Record<string, unknown>).benefits as Array<Record<string, unknown>>)[0];
    if (!rolling) throw new Error("Fixture requires a benefit");
    rolling.schedule = { kind: "rolling_window", timezone: "UTC", intervalMonths: null };
    assert.throws(() => validateCatalogPackage(badWindow), /intervalMonths must be positive/);

    const badTimezone = cloneFixture();
    const timezoneBenefit = ((badTimezone.product as Record<string, unknown>).benefits as Array<Record<string, unknown>>)[0];
    if (!timezoneBenefit) throw new Error("Fixture requires a benefit");
    timezoneBenefit.schedule = { kind: "calendar_month", timezone: "Not/A_Timezone", intervalMonths: null };
    assert.throws(() => validateCatalogPackage(badTimezone), /valid IANA timezone/);
  });

  it("requires issuer evidence and forbids synthetic evidence in production", () => {
    const changed = cloneFixture();
    changed.kind = "production";

    assert.throws(() => validateCatalogPackage(changed), /issuer-primary source/);
  });

  it("allowlists issuer-controlled source domains", () => {
    const changed = cloneFixture();
    changed.kind = "production";
    const sources = changed.sources as Array<Record<string, unknown>>;
    if (sources[0] === undefined) throw new Error("Fixture requires one source");
    sources[0].kind = "issuer_primary";
    sources[0].url = "https://untrusted.example/card";

    assert.throws(() => validateCatalogPackage(changed), /source host is not allowlisted/);
  });

  it("requires an explicit review date for approval", () => {
    const changed = cloneFixture();
    changed.review = { status: "approved", approvedOn: null, reviewedBy: null };

    assert.throws(() => validateCatalogPackage(changed), /approvedOn and review\.reviewedBy are required/);
  });

  it("requires complete publication metadata only for approved packages", () => {
    const changed = cloneFixture();
    changed.publication = {
      nextVerificationOn: null,
      importedBy: null,
      changeSummary: null,
    };

    assert.throws(() => validateCatalogPackage(changed), /complete publication metadata/);

    const draft = cloneFixture();
    draft.review = { status: "draft", approvedOn: null, reviewedBy: null };
    draft.publication = {
      nextVerificationOn: null,
      importedBy: null,
      changeSummary: null,
    };
    assert.equal(validateCatalogPackage(draft).review.status, "draft");
  });

  it("never publishes a synthetic fixture even when it was reviewed", () => {
    const validated = validateCatalogPackage(fixture);

    assert.throws(() => assertCatalogPackagePublishable(validated), /Synthetic fixture packages cannot be published/);
  });
});
