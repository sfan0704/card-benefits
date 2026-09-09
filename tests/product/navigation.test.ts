import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PRODUCT_NAVIGATION } from "../../src/product/navigation.ts";

describe("private product navigation", () => {
  it("contains every implementation-ready MVP destination", () => {
    assert.deepEqual(
      PRODUCT_NAVIGATION.map(({ href }) => href),
      ["/use-soon", "/cards", "/best-card", "/reminders", "/settings"],
    );
  });

  it("uses unique, absolute, human-labeled destinations", () => {
    assert.equal(new Set(PRODUCT_NAVIGATION.map(({ href }) => href)).size, PRODUCT_NAVIGATION.length);
    for (const item of PRODUCT_NAVIGATION) {
      assert.match(item.href, /^\/[a-z-]+$/);
      assert.ok(item.label.trim());
      assert.ok(item.shortLabel.trim());
    }
  });
});
