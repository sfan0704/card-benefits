import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";

const review = readFileSync("docs/mvp-go-no-go-review.md", "utf8");
const productBrief = readFileSync("docs/product-brief.md", "utf8");
const dataBoundaries = readFileSync("docs/data-boundaries.md", "utf8");
const settings = readFileSync("src/app/(product)/settings/page.tsx", "utf8");
const bestCard = readFileSync("src/app/(product)/best-card/page.tsx", "utf8");
const css = readFileSync("src/app/globals.css", "utf8");
const nextConfig = readFileSync("next.config.ts", "utf8");
const endToEndSql = readFileSync("supabase/tests/database/zzzzzzzz_mvp_end_to_end_test.sql", "utf8");

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`;
    return entry.isDirectory() ? sourceFiles(path) : /\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("manual private-beta release boundary", () => {
  it("keeps every primary product route present", () => {
    for (const path of [
      "src/app/(product)/use-soon/page.tsx",
      "src/app/(product)/cards/page.tsx",
      "src/app/(product)/cards/[cardId]/page.tsx",
      "src/app/(product)/best-card/page.tsx",
      "src/app/(product)/reminders/page.tsx",
      "src/app/(product)/settings/page.tsx",
    ]) {
      assert.equal(existsSync(path), true, `Missing MVP route source: ${path}`);
    }
  });

  it("states the constrained go and every explicit no-go", () => {
    assert.match(review, /conditional go for the manual private beta/i);
    for (const boundary of ["Connected discovery", "External reminders", "General/public launch"]) {
      assert.match(review, new RegExp(`\\*\\*${boundary}:\\*\\* no-go`, "i"));
    }
    assert.match(productBrief, /Provider-assisted discovery stays disabled/);
    assert.match(settings, /Connect issuer — unavailable/);
    assert.match(bestCard, /getCurrentUserBestCardRanking/);
    assert.match(bestCard, /No purchase or merchant is collected/);
    assert.match(review, /\*\*Hosted Best Card recommendation:\*\* go/i);
  });

  it("keeps prohibited connection and payment details outside the manual cut", () => {
    assert.doesNotMatch(dataBoundaries, /masked last four/i);
    assert.match(endToEndSql, /Prohibited MVP storage column exists/);
    for (const name of ["card_number", "last_four", "cvv", "issuer_password", "transaction_id", "merchant", "balance", "budget"]) {
      assert.match(endToEndSql, new RegExp(`'${name}'`));
    }
  });

  it("retains responsive and anti-framing production boundaries", () => {
    assert.match(css, /@media \(max-width: 760px\)/);
    assert.match(css, /@media \(max-width: 460px\)/);
    assert.match(css, /\.side-rail \{ display: none; \}/);
    assert.match(css, /\.mobile-nav \{ position: fixed;/);
    assert.match(css, /\.reminder-list article \{ grid-template-columns: 48px minmax\(0, 1fr\); \}/);
    assert.match(nextConfig, /X-Frame-Options", value: "DENY"/);
    assert.doesNotMatch(nextConfig, /ENABLE_LOCAL_MOBILE_QA/);
  });

  it("keeps application source free of ad-hoc console logging", () => {
    for (const path of sourceFiles("src")) {
      const source = readFileSync(path, "utf8");
      assert.doesNotMatch(source, /console\.(?:log|error|warn|info)\s*\(/, `Ad-hoc logging found in ${path}`);
    }
  });

  it("requires complete two-user deletion and stale-session evidence", () => {
    for (const evidence of [
      "CAR-18 two-user manual MVP end-to-end validation passed",
      "complete_account_deletion",
      "owner_user_id",
      "User B observed user A private MVP state",
      "Deleted user A was reprovisioned",
      "Lifecycle history is append-only",
    ]) {
      assert.equal(endToEndSql.includes(evidence), true, `Missing end-to-end evidence: ${evidence}`);
    }
  });
});
