import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const controlSource = readFileSync("src/components/benefit-usage-control.tsx", "utf8");
const queueSource = readFileSync("src/app/(product)/use-soon/page.tsx", "utf8");
const actionSource = readFileSync("src/server/benefits/actions.ts", "utf8");

describe("one-tap benefit usage control", () => {
  it("records untouched and fully used without an amount field", () => {
    assert.match(controlSource, /value="0">Untouched/);
    assert.match(controlSource, /value=\{allowance\}>Fully used/);
  });

  it("reveals the cumulative amount only for partial usage", () => {
    assert.match(controlSource, /<details>/);
    assert.match(controlSource, />Partly used<\/summary>/);
    assert.match(controlSource, /name="reportedTotal"/);
  });

  it("is available directly from the owner-scoped Use Soon queue", () => {
    assert.match(queueSource, /<BenefitUsageControl/);
    assert.match(queueSource, /returnTo="\/use-soon"/);
    assert.match(actionSource, /requestedReturnPath === "\/use-soon"/);
  });
});
