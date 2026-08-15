import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

function sourceFiles(root: string): string[] {
  return readdirSync(root).flatMap((entry) => {
    const path = join(root, entry);
    return statSync(path).isDirectory() ? sourceFiles(path) : [path];
  }).filter((path) => /\.(?:ts|tsx)$/.test(path));
}

describe("client bundle authentication boundary", () => {
  it("has no browser Supabase client or client-side session module", () => {
    for (const path of sourceFiles("src")) {
      const source = readFileSync(path, "utf8");
      assert.equal(source.includes("createBrowserClient"), false, `${path} creates a browser Supabase client`);
      if (/^[\s\S]*?["']use client["'];/.test(source)) {
        assert.equal(source.includes("@supabase/"), false, `${path} imports Supabase into a Client Component`);
        assert.equal(source.includes("server/auth"), false, `${path} imports server auth into a Client Component`);
      }
    }
  });

  it("marks the cookie-backed client factory as server-only", () => {
    const source = readFileSync("src/server/auth/supabase-server-client.ts", "utf8");
    assert.match(source, /^import "server-only";/);
    assert.match(source, /encode: "tokens-only"/);
  });
});
