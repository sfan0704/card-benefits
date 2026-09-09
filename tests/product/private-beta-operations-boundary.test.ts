import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const operations = readFileSync("docs/runbooks/private-beta-operations.md", "utf8");
const participantGuide = readFileSync("docs/private-beta-participant-guide.md", "utf8");
const privacyPage = readFileSync("src/app/privacy/page.tsx", "utf8");
const signInPage = readFileSync("src/app/(auth)/sign-in/page.tsx", "utf8");
const settingsPage = readFileSync("src/app/(product)/settings/page.tsx", "utf8");

describe("private-beta operating boundary", () => {
  it("publishes privacy details before sign-in and beside the disabled connection", () => {
    assert.match(signInPage, /href="\/privacy"/);
    assert.match(signInPage, /before continuing/);
    assert.match(settingsPage, /Connect issuer — unavailable/);
    assert.match(settingsPage, /href="\/privacy"/);
    assert.match(privacyPage, /Connections are not enabled/);
    assert.match(privacyPage, /Google sign-in data held by Supabase Auth/);
    assert.match(privacyPage, /Application tables copy only the verified issuer\/subject mapping/);
    assert.match(privacyPage, /explicit consent/);
    assert.match(privacyPage, /manual alternative will remain available/i);
  });

  it("keeps prohibited payment, connection, and support data out of the beta", () => {
    for (const prohibited of [
      "Card numbers, masked card digits, security codes",
      "Purchases, merchants, receipts, transactions, statements, balances, payments, or budgets",
      "issuer passwords",
      "financial screenshot",
    ]) {
      assert.match(`${privacyPage}\n${settingsPage}`, new RegExp(prohibited, "i"));
    }
    assert.match(operations, /persist no raw payload/);
    assert.match(operations, /Never request an export, session cookie/);
  });

  it("documents separate environments, least privilege, and operator-owned security gates", () => {
    assert.match(operations, /mhppghkxnalfoispkija/);
    assert.match(operations, /atgnooivdbdrihxwfelf/);
    assert.match(operations, /Preview builds receive no hosted Auth\/database variables and cannot authenticate/);
    assert.match(operations, /Production has only `APP_ENV`, `APP_ORIGIN`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY`/);
    assert.match(operations, /no service-role key or database password in app environment/i);
    assert.match(operations, /no paid upgrade solely for MFA or team enforcement/i);
    assert.match(operations, /Optional: enable individual MFA or passkeys/i);
    assert.match(operations, /unique password stored in the operator's password manager/i);
    assert.match(operations, /Keep the Google OAuth consent screen in Testing/);
    assert.match(operations, /cap its private tester allowlist at the operator plus five participants/);
    assert.match(operations, /incomplete brand configuration, and zero test users/);
    assert.match(operations, /production homepage, deployed `\/privacy` URL, and exact production app domain/);
    assert.match(operations, /remained External\/Testing rather than published/);
  });

  it("contains explicit response paths for every required operating incident", () => {
    for (const heading of [
      "Data-isolation or prohibited-data incident",
      "Connector outage or unsafe payload",
      "In-app notification failure",
      "Application regression and rollback",
      "Deletion failure",
      "Backup and recovery",
    ]) {
      assert.match(operations, new RegExp(`###? ${heading}`));
    }
    assert.match(operations, /promote the last known healthy Vercel deployment/);
    assert.match(operations, /Prefer a new reviewed forward-fix migration/);
  });

  it("requires a tested non-production restore without overstating free-plan recovery", () => {
    assert.match(operations, /have passed with synthetic data outside production/);
    assert.match(operations, /Never run it on production/);
    assert.match(operations, /no automatic platform backup/);
    assert.match(operations, /one documented platform restore rehearsal into an isolated non-production target/);
  });

  it("corrects catalog assertions by immutable supersession", () => {
    assert.match(operations, /Create a new package and immutable product\/benefit version/);
    assert.match(operations, /Do not edit an already published package, migration, or historical owner period/);
    assert.match(operations, /fail closed by marking the product unsupported through a reviewed forward migration/);
  });

  it("uses conservative invitations and non-budgeting exit signals", () => {
    assert.match(operations, /Cohort limit: five invited participants outside the operator/);
    assert.match(operations, /at least 14 consecutive days/);
    assert.match(operations, /at least four of five participants can identify an available supported benefit/);
    assert.match(operations, /not transaction volume, spend, balances, budgets, engagement time, or advertising metrics/);
    assert.match(participantGuide, /Reply directly to this invitation/);
    assert.doesNotMatch(participantGuide, /\[private support channel\]/);
    assert.match(participantGuide, /Do not publish the OAuth app, create a public signup link/i);
    assert.match(participantGuide, /add only that participant's Google account to the private OAuth tester allowlist/i);
    assert.match(operations, /just-in-time technical step, not a readiness blocker/i);
  });
});
