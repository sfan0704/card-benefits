import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { rankUseSoonActions, type UseSoonAction } from "../../src/domain/use-soon/prioritize.ts";

function action(overrides: Partial<UseSoonAction> & Pick<UseSoonAction, "id">): UseSoonAction {
  return {
    reason: "benefit_expiring",
    title: "Use benefit",
    cardName: "Example Card",
    benefitName: "Example credit",
    dueOn: "2026-08-31",
    estimatedValue: "25",
    ...overrides,
  };
}

describe("Use Soon prioritization", () => {
  it("puts safety and connection attention ahead of ordinary value opportunities", () => {
    const ranked = rankUseSoonActions(
      [
        action({ id: "high-value", estimatedValue: "500" }),
        action({ id: "enroll", reason: "enrollment_required", estimatedValue: "10" }),
        action({ id: "connection", reason: "connection_attention", estimatedValue: null }),
      ],
      "2026-08-02",
    );

    assert.deepEqual(
      ranked.map(({ id }) => id),
      ["connection", "enroll", "high-value"],
    );
  });

  it("orders equal reasons by due date, then value, then stable labels and id", () => {
    const ranked = rankUseSoonActions(
      [
        action({ id: "later", dueOn: "2026-09-01", estimatedValue: "1000" }),
        action({ id: "low", dueOn: "2026-08-15", estimatedValue: "10", cardName: "Zulu Card" }),
        action({ id: "high", dueOn: "2026-08-15", estimatedValue: "20", cardName: "Zulu Card" }),
        action({ id: "alpha-b", dueOn: null, estimatedValue: null, cardName: "Alpha Card" }),
        action({ id: "alpha-a", dueOn: null, estimatedValue: null, cardName: "Alpha Card" }),
      ],
      "2026-08-02",
    );

    assert.deepEqual(
      ranked.map(({ id }) => id),
      ["high", "low", "later", "alpha-a", "alpha-b"],
    );
  });

  it("labels overdue, today, soon, later, and undated actions without guessing dates", () => {
    const ranked = rankUseSoonActions(
      [
        action({ id: "overdue", dueOn: "2026-08-01" }),
        action({ id: "today", dueOn: "2026-08-02" }),
        action({ id: "soon", dueOn: "2026-09-01" }),
        action({ id: "later", dueOn: "2026-09-02" }),
        action({ id: "undated", dueOn: null }),
      ],
      "2026-08-02",
    );

    assert.deepEqual(
      Object.fromEntries(ranked.map(({ id, daysRemaining, urgency }) => [id, { daysRemaining, urgency }])),
      {
        overdue: { daysRemaining: -1, urgency: "overdue" },
        today: { daysRemaining: 0, urgency: "today" },
        soon: { daysRemaining: 30, urgency: "soon" },
        later: { daysRemaining: 31, urgency: "later" },
        undated: { daysRemaining: null, urgency: "undated" },
      },
    );
  });

  it("normalizes values and does not mutate the caller's list", () => {
    const actions = [action({ id: "normalized", estimatedValue: "25.00" })];
    const original = structuredClone(actions);

    const ranked = rankUseSoonActions(actions, "2026-08-02");

    assert.equal(ranked[0]?.estimatedValue, "25");
    assert.deepEqual(actions, original);
  });

  it("rejects ambiguous or invalid actions", () => {
    assert.throws(
      () => rankUseSoonActions([action({ id: "same" }), action({ id: "same" })], "2026-08-02"),
      /Duplicate Use Soon action id/,
    );
    assert.throws(
      () => rankUseSoonActions([action({ id: "negative", estimatedValue: "-1" })], "2026-08-02"),
      /negative estimated value/,
    );
    assert.throws(
      () => rankUseSoonActions([action({ id: "missing", title: " " })], "2026-08-02"),
      /missing a label/,
    );
  });
});
