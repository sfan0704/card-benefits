import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createWelcomeOfferReversalEvent,
  createWelcomeOfferSetTotalEvent,
  createWelcomeOfferStateEvent,
  deriveWelcomeOfferProgress,
  type WelcomeOfferTerms,
} from "../../src/domain/welcome-offers/progress.ts";

const terms: WelcomeOfferTerms = {
  id: "offer-1",
  startsOn: "2026-06-01",
  deadline: "2026-08-31",
  spendTarget: "6000",
  rewardAmount: "100000",
  rewardUnit: "points",
};

function metadata(id: string, day = "2026-08-02") {
  return { id, occurredOn: day, recordedAt: `${day}T12:00:00.000Z` };
}

describe("manual welcome-offer progress", () => {
  it("starts unknown rather than assuming zero spend", () => {
    assert.deepEqual(deriveWelcomeOfferProgress(terms, [], "2026-08-02"), {
      state: "unknown",
      knowledge: "unknown",
      reportedProgress: null,
      remaining: null,
      targetReached: null,
      completionReported: false,
      cancelled: false,
      daysRemaining: 29,
    });
  });

  it("tracks one user-reported cumulative total without purchases", () => {
    const setProgress = createWelcomeOfferSetTotalEvent(terms, [], "2500.00", metadata("set-2500"));
    const result = deriveWelcomeOfferProgress(terms, [setProgress], "2026-08-02");

    assert.equal(setProgress.progressDelta, "2500");
    assert.equal(result.state, "tracking");
    assert.equal(result.reportedProgress, "2500");
    assert.equal(result.remaining, "3500");
    assert.equal("transactions" in result, false);
    assert.equal("purchases" in result, false);
  });

  it("stores a correction as a delta without rewriting history", () => {
    const set2500 = createWelcomeOfferSetTotalEvent(terms, [], "2500", metadata("set-2500"));
    const set2000 = createWelcomeOfferSetTotalEvent(terms, [set2500], "2000", metadata("set-2000", "2026-08-03"));

    assert.equal(set2500.progressDelta, "2500");
    assert.equal(set2000.progressDelta, "-500");
    assert.equal(deriveWelcomeOfferProgress(terms, [set2500, set2000], "2026-08-03").reportedProgress, "2000");
  });

  it("shows target reached but does not infer that the reward was received", () => {
    const setTarget = createWelcomeOfferSetTotalEvent(terms, [], "6000", metadata("set-target"));
    const result = deriveWelcomeOfferProgress(terms, [setTarget], "2026-08-02");

    assert.equal(result.state, "target_reached");
    assert.equal(result.targetReached, true);
    assert.equal(result.completionReported, false);
  });

  it("requires a separate manual completion event", () => {
    const setTarget = createWelcomeOfferSetTotalEvent(terms, [], "6000", metadata("set-target"));
    const complete = createWelcomeOfferStateEvent(terms, "mark_completed", metadata("complete", "2026-08-03"));
    const reopen = createWelcomeOfferStateEvent(terms, "reopen", metadata("reopen", "2026-08-04"));

    assert.equal(deriveWelcomeOfferProgress(terms, [setTarget, complete], "2026-08-03").state, "completed");
    assert.equal(deriveWelcomeOfferProgress(terms, [setTarget, complete, reopen], "2026-08-04").state, "target_reached");
  });

  it("expires after the deadline, while an unknown deadline stays undated", () => {
    assert.equal(deriveWelcomeOfferProgress(terms, [], "2026-09-01").state, "expired");
    assert.equal(deriveWelcomeOfferProgress({ ...terms, deadline: null }, [], "2026-09-01").daysRemaining, null);
  });

  it("supports auditable reversal and rejects reversing it twice", () => {
    const set2500 = createWelcomeOfferSetTotalEvent(terms, [], "2500", metadata("set-2500"));
    const reverse = createWelcomeOfferReversalEvent(terms, [set2500], "set-2500", metadata("reverse", "2026-08-03"));

    assert.equal(deriveWelcomeOfferProgress(terms, [set2500, reverse], "2026-08-03").reportedProgress, "0");
    assert.throws(
      () => createWelcomeOfferReversalEvent(terms, [set2500, reverse], "set-2500", metadata("reverse-again", "2026-08-04")),
      /already been reversed/,
    );
  });

  it("keeps future updates out of historical snapshots", () => {
    const set2500 = createWelcomeOfferSetTotalEvent(terms, [], "2500", metadata("set-2500", "2026-08-03"));

    assert.equal(deriveWelcomeOfferProgress(terms, [set2500], "2026-08-02").state, "unknown");
    assert.equal(deriveWelcomeOfferProgress(terms, [set2500], "2026-08-03").reportedProgress, "2500");
  });

  it("rejects invalid terms and progress instead of guessing", () => {
    assert.throws(
      () => deriveWelcomeOfferProgress({ ...terms, deadline: "2026-05-31" }, [], "2026-08-02"),
      /deadline cannot precede/,
    );
    assert.throws(
      () => createWelcomeOfferSetTotalEvent(terms, [], "-1", metadata("negative")),
      /cannot be negative/,
    );
    assert.throws(
      () => createWelcomeOfferStateEvent(terms, "cancel", metadata("too-early", "2026-05-31")),
      /before the welcome offer starts/,
    );
  });
});
