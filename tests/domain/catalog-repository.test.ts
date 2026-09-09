import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  canonicalJson,
  loadCatalogRepository,
  validateCatalogRepository,
} from "../../src/catalog/repository.ts";

const fixturePath = new URL("../../catalog/products/example-rewards-card.json", import.meta.url);
const fixtureText = readFileSync(fixturePath, "utf8");
const fixture = JSON.parse(fixtureText) as Record<string, unknown>;

function packageText(change: (value: Record<string, unknown>) => void): string {
  const cloned = structuredClone(fixture);
  change(cloned);
  return JSON.stringify(cloned);
}

function reverseObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reverseObjectKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).reverse().map(([key, item]) => [key, reverseObjectKeys(item)]),
    );
  }
  return value;
}

describe("catalog repository validation", () => {
  it("loads every repository package into a minimal, deterministic manifest", () => {
    const manifest = loadCatalogRepository(fileURLToPath(new URL("../../catalog/products/", import.meta.url)));

    assert.deepEqual(manifest, [
      {
        path: "american-express/platinum-card-us-consumer-2025-refresh.json",
        packageId: "american-express.platinum-card-us-consumer.2025-09-18",
        productVersionKey: "american-express/platinum-card-us-consumer/2025-refresh-us-consumer",
        kind: "production",
        reviewStatus: "approved",
        contentSha256: "54fc83252b2ae70311d930ea40b23ad919462ecc8d1d387d5412cf2a1c0286ec",
      },
      {
        path: "example-rewards-card.json",
        packageId: "example-bank.example-rewards-card.synthetic-2026-01",
        productVersionKey: "example-bank/example-rewards-card/synthetic-2026-01",
        kind: "synthetic_fixture",
        reviewStatus: "approved",
        contentSha256: "0e7ed2c95701deeda8184bd51ab21e962a2d89afec2e2b6008bec695cf3a4ea7",
      },
    ]);

    const serialized = JSON.stringify(manifest);
    assert.doesNotMatch(serialized, /instructions|publisher|retrievedOn|citations|url/);
  });

  it("uses canonical object-key order while preserving semantic array order", () => {
    assert.equal(canonicalJson({ b: 2, a: { d: 4, c: 3 } }), '{"a":{"c":3,"d":4},"b":2}');
    assert.equal(canonicalJson({ list: ["b", "a"] }), '{"list":["b","a"]}');

    const reordered = JSON.stringify(reverseObjectKeys(fixture));
    const [originalManifest] = validateCatalogRepository([{ relativePath: "card.json", sourceText: fixtureText }]);
    const [reorderedManifest] = validateCatalogRepository([{ relativePath: "card.json", sourceText: reordered }]);
    assert.match(originalManifest?.contentSha256 ?? "", /^[a-f0-9]{64}$/);
    assert.equal(reorderedManifest?.contentSha256, originalManifest?.contentSha256);
  });

  it("sorts discovery input without mutating the caller", () => {
    const second = packageText((value) => {
      value.packageId = "example-bank.second-card.synthetic-2026-01";
      const product = value.product as Record<string, unknown>;
      product.slug = "second-card";
      product.displayName = "Second Card";
    });
    const sources = [
      { relativePath: "z-card.json", sourceText: second },
      { relativePath: "a-card.json", sourceText: fixtureText },
    ];
    const original = structuredClone(sources);

    assert.deepEqual(
      validateCatalogRepository(sources).map(({ path }) => path),
      ["a-card.json", "z-card.json"],
    );
    assert.deepEqual(sources, original);
  });

  it("rejects malformed JSON, invalid packages, and unsafe paths", () => {
    assert.throws(
      () => validateCatalogRepository([{ relativePath: "broken.json", sourceText: "{" }]),
      /broken\.json is not valid JSON/,
    );
    assert.throws(
      () => validateCatalogRepository([{ relativePath: "invalid.json", sourceText: packageText((value) => {
        value.transactions = [];
      }) }]),
      /unknown fields: transactions/,
    );
    assert.throws(
      () => validateCatalogRepository([{ relativePath: "../outside.json", sourceText: fixtureText }]),
      /Invalid catalog package path/,
    );
  });

  it("rejects duplicate package and product-version identities", () => {
    assert.throws(
      () => validateCatalogRepository([
        { relativePath: "a.json", sourceText: fixtureText },
        { relativePath: "b.json", sourceText: fixtureText },
      ]),
      /Duplicate catalog package id/,
    );

    const newPackageId = packageText((value) => {
      value.packageId = "another-package-id";
    });
    assert.throws(
      () => validateCatalogRepository([
        { relativePath: "a.json", sourceText: fixtureText },
        { relativePath: "b.json", sourceText: newPackageId },
      ]),
      /Duplicate catalog product version/,
    );
  });
});
