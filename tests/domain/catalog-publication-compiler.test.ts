import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  compileCatalogPublication,
  stableCatalogUuid,
} from "../../src/catalog/compile-publication.ts";
import { validateCatalogPackage } from "../../src/catalog/validate-package.ts";

const fixturePath = new URL("../fixtures/catalog/publishable-example-card.json", import.meta.url);
const goldenSqlPath = new URL("../../supabase/tests/fixtures/catalog_publication_compiler.sql", import.meta.url);
const amexPackagePath = new URL(
  "../../catalog/products/american-express/platinum-card-us-consumer-2025-refresh.json",
  import.meta.url,
);
const amexMigrationPath = new URL(
  "../../supabase/migrations/20260816000100_publish_amex_platinum_us_consumer.sql",
  import.meta.url,
);
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as unknown;

function cloneFixture(): Record<string, unknown> {
  return structuredClone(fixture) as Record<string, unknown>;
}

describe("catalog publication compiler", () => {
  it("uses stable RFC-compatible UUIDs", () => {
    const first = stableCatalogUuid("product", "compiler-test-issuer/example-card");
    const second = stableCatalogUuid("product", "compiler-test-issuer/example-card");

    assert.equal(first, second);
    assert.match(first, /^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    assert.notEqual(first, stableCatalogUuid("benefit-definition", "compiler-test-issuer/example-card"));
  });

  it("compiles byte-for-byte deterministic, atomic, evidence-complete SQL", () => {
    const catalogPackage = validateCatalogPackage(fixture);
    const first = compileCatalogPublication(catalogPackage);
    const second = compileCatalogPublication(catalogPackage);

    assert.equal(first, second);
    assert.match(first, /^begin;/);
    assert.match(first, /catalog-package-sha256: [a-f0-9]{64}/);
    assert.match(first, /insert into catalog\.catalog_packages/);
    assert.match(first, /insert into catalog\.card_product_version_sources/);
    assert.match(first, /insert into catalog\.benefit_version_sources/);
    assert.match(first, /select catalog\.assert_package_complete/);
    assert.match(first, /insert into catalog\.publication_events/);
    assert.match(first, /Catalog publication conflict:/);
    assert.match(first, /Compiler''s Example Card/);
    assert.match(first, /commit;\n$/);
    assert.equal(first, readFileSync(goldenSqlPath, "utf8"));
  });

  it("keeps the reviewed Amex package and checked-in production migration byte-for-byte aligned", () => {
    const catalogPackage = validateCatalogPackage(
      JSON.parse(readFileSync(amexPackagePath, "utf8")) as unknown,
    );

    assert.equal(
      compileCatalogPublication(catalogPackage),
      readFileSync(amexMigrationPath, "utf8"),
    );
  });

  it("rejects unapproved, synthetic, and unsafe packages", () => {
    const draft = cloneFixture();
    draft.review = { status: "draft", approvedOn: null, reviewedBy: null };
    draft.publication = { nextVerificationOn: null, importedBy: null, changeSummary: null };
    assert.throws(
      () => compileCatalogPublication(validateCatalogPackage(draft)),
      /explicit approval/,
    );

    const synthetic = cloneFixture();
    synthetic.kind = "synthetic_fixture";
    const sources = synthetic.sources as Array<Record<string, unknown>>;
    if (sources[0] === undefined) throw new Error("Fixture requires one source");
    sources[0].kind = "synthetic_fixture";
    assert.throws(
      () => compileCatalogPublication(validateCatalogPackage(synthetic)),
      /Synthetic fixture packages cannot be published/,
    );

    const unsafe = cloneFixture();
    const publication = unsafe.publication as Record<string, unknown>;
    publication.changeSummary = "unsafe\u0000text";
    assert.throws(
      () => compileCatalogPublication(validateCatalogPackage(unsafe)),
      /unsafe control character/,
    );
  });
});
