import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyNoStoreHeaders,
  AUTH_NO_STORE_HEADERS,
  hardenAuthCookieOptions,
} from "../../src/server/auth/session-cookies.ts";

describe("server-only session cookie policy", () => {
  it("overrides weaker library options and removes a cookie domain", () => {
    const options = hardenAuthCookieOptions(
      {
        domain: ".example.test",
        httpOnly: false,
        maxAge: 60,
        path: "/auth",
        sameSite: "none",
        secure: false,
      },
      "preview",
    );

    assert.deepEqual(options, {
      httpOnly: true,
      maxAge: 60,
      path: "/",
      sameSite: "lax",
      secure: true,
    });
    assert.equal("domain" in options, false);
  });

  it("uses an HttpOnly non-Secure cookie only for the loopback integration runtime", () => {
    const options = hardenAuthCookieOptions({}, "integration");
    assert.equal(options.httpOnly, true);
    assert.equal(options.secure, false);
    assert.equal(options.sameSite, "lax");
  });

  it("applies private no-store headers and preserves stricter refresh headers", () => {
    const headers = new Headers();
    applyNoStoreHeaders(headers, { "Cache-Control": "private, no-store, max-age=0", "X-Test": "set" });

    assert.equal(headers.get("cache-control"), "private, no-store, max-age=0");
    assert.equal(headers.get("expires"), AUTH_NO_STORE_HEADERS.Expires);
    assert.equal(headers.get("pragma"), AUTH_NO_STORE_HEADERS.Pragma);
    assert.equal(headers.get("x-test"), "set");
  });
});
