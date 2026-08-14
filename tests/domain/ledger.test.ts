import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createAddUsageEvent,
  createReversalEvent,
  createSetTotalEvent,
  createStateEvent,
  deriveBenefitUsage,
  type BenefitLedgerPeriod,
  type BenefitUsageEvent,
} from "../../src/domain/benefits/ledger.ts";

const period: BenefitLedgerPeriod = {
  id: "period-2026-08",
  startsOn: "2026-08-01",
  endsOn: "2026-09-01",
  allowance: "25",
  unit: "currency",
  currency: "USD",
};

function metadata(id: string, day = "2026-08-02") {
  return { id, occurredOn: day, recordedAt: `${day}T12:00:00.000Z` };
}

describe("append-only benefit usage", () => {
  it("starts unknown instead of treating an empty ledger as unused", () => {
    assert.deepEqual(deriveBenefitUsage(period, [], "2026-08-02"), {
      state: "unknown",
      knowledge: "unknown",
      used: null,
      remaining: null,
      skipped: false,
      unavailable: false,
    });
  });

  it("records a manually reported partial total as a delta", () => {
    const setNine = createSetTotalEvent(period, [], "9.00", metadata("set-nine"));
    assert.equal(setNine.consumedDelta, "9");
    assert.equal(setNine.reportedTotal, "9");
    assert.deepEqual(deriveBenefitUsage(period, [setNine], "2026-08-02"), {
      state: "partial",
      knowledge: "known",
      used: "9",
      remaining: "16",
      skipped: false,
      unavailable: false,
    });
  });

  it("corrects a total without rewriting the prior event", () => {
    const setNine = createSetTotalEvent(period, [], "9", metadata("set-nine"));
    const setFive = createSetTotalEvent(period, [setNine], "5", metadata("set-five", "2026-08-03"));
    assert.equal(setFive.consumedDelta, "-4");
    assert.equal(setNine.consumedDelta, "9");
    assert.equal(deriveBenefitUsage(period, [setNine, setFive], "2026-08-03").remaining, "20");
  });

  it("allows an explicit zero total to mean unused", () => {
    const confirmZero = createSetTotalEvent(period, [], "0", metadata("confirm-zero"));
    assert.equal(confirmZero.consumedDelta, "0");
    assert.equal(deriveBenefitUsage(period, [confirmZero], "2026-08-02").state, "unused");
  });

  it("supports additive use and an auditable reversal", () => {
    const addNine = createAddUsageEvent(period, [], "9", metadata("add-nine"));
    const reverse = createReversalEvent(period, [addNine], addNine.id, metadata("reverse-nine", "2026-08-03"));
    assert.equal(reverse.consumedDelta, "-9");
    assert.equal(reverse.reversesEventId, "add-nine");
    assert.deepEqual(deriveBenefitUsage(period, [addNine, reverse], "2026-08-03"), {
      state: "unused",
      knowledge: "known",
      used: "0",
      remaining: "25",
      skipped: false,
      unavailable: false,
    });
  });

  it("rejects a duplicate reversal", () => {
    const addNine = createAddUsageEvent(period, [], "9", metadata("add-nine"));
    const reverse = createReversalEvent(period, [addNine], addNine.id, metadata("reverse-nine", "2026-08-03"));
    assert.throws(
      () => createReversalEvent(period, [addNine, reverse], addNine.id, metadata("reverse-again", "2026-08-04")),
      /already been reversed/,
    );
  });

  it("tracks skip and unskip without changing the amount", () => {
    const setNine = createSetTotalEvent(period, [], "9", metadata("set-nine"));
    const skip = createStateEvent(period, "skip", metadata("skip", "2026-08-03"));
    const unskip = createStateEvent(period, "unskip", metadata("unskip", "2026-08-04"));
    assert.equal(deriveBenefitUsage(period, [setNine, skip], "2026-08-03").state, "skipped");
    assert.equal(deriveBenefitUsage(period, [setNine, skip, unskip], "2026-08-04").state, "partial");
    assert.equal(deriveBenefitUsage(period, [setNine, skip, unskip], "2026-08-04").used, "9");
  });

  it("tracks unavailable and restore independently from usage", () => {
    const unavailable = createStateEvent(period, "mark_unavailable", metadata("unavailable"));
    const restore = createStateEvent(period, "restore", metadata("restore", "2026-08-03"));
    assert.equal(deriveBenefitUsage(period, [unavailable], "2026-08-02").state, "unavailable");
    assert.equal(deriveBenefitUsage(period, [unavailable, restore], "2026-08-03").state, "unknown");
  });

  it("can return a known ledger to unknown without deleting history", () => {
    const setNine = createSetTotalEvent(period, [], "9", metadata("set-nine"));
    const markUnknown = createStateEvent(period, "mark_unknown", metadata("unknown", "2026-08-03"));
    assert.deepEqual(deriveBenefitUsage(period, [setNine, markUnknown], "2026-08-03"), {
      state: "unknown",
      knowledge: "unknown",
      used: null,
      remaining: null,
      skipped: false,
      unavailable: false,
    });
  });

  it("uses an ended state after the exclusive period boundary", () => {
    const setNine = createSetTotalEvent(period, [], "9", metadata("set-nine"));
    assert.equal(deriveBenefitUsage(period, [setNine], "2026-09-01").state, "ended");
  });

  it("rejects totals and additive events outside the allowance", () => {
    assert.throws(() => createSetTotalEvent(period, [], "26", metadata("too-high")), /within the benefit allowance/);
    const setTwenty = createSetTotalEvent(period, [], "20", metadata("set-twenty"));
    assert.throws(
      () => createAddUsageEvent(period, [setTwenty], "6", metadata("add-six", "2026-08-03")),
      /outside the period allowance/,
    );
  });

  it("rejects cross-period and out-of-period events", () => {
    const wrongPeriod: BenefitUsageEvent = {
      id: "wrong-period",
      periodId: "another-period",
      eventType: "consume",
      consumedDelta: "1",
      occurredOn: "2026-08-02",
      recordedAt: "2026-08-02T12:00:00.000Z",
      sourceType: "user_reported",
      confidence: "confirmed",
    };
    assert.throws(() => deriveBenefitUsage(period, [wrongPeriod], "2026-08-02"), /another benefit period/);

    const afterPeriod: BenefitUsageEvent = { ...wrongPeriod, id: "after-period", periodId: period.id, occurredOn: "2026-09-01" };
    assert.throws(() => deriveBenefitUsage(period, [afterPeriod], "2026-09-01"), /after the benefit period/);
  });

  it("replays events deterministically by recorded time and id", () => {
    const setNine = createSetTotalEvent(period, [], "9", metadata("b-event"));
    const skip = createStateEvent(period, "skip", { ...metadata("a-event"), recordedAt: setNine.recordedAt });
    assert.equal(deriveBenefitUsage(period, [setNine, skip], "2026-08-02").state, "skipped");
    assert.deepEqual(
      deriveBenefitUsage(period, [setNine, skip], "2026-08-02"),
      deriveBenefitUsage(period, [skip, setNine], "2026-08-02"),
    );
  });

  it("does not leak later effective updates into an earlier snapshot", () => {
    const setNine = createSetTotalEvent(period, [], "9", metadata("set-nine", "2026-08-03"));

    assert.equal(deriveBenefitUsage(period, [setNine], "2026-08-02").state, "unknown");
    assert.equal(deriveBenefitUsage(period, [setNine], "2026-08-03").used, "9");
  });

  it("validates state-event dates when they are created", () => {
    assert.throws(
      () => createStateEvent(period, "skip", metadata("late-skip", "2026-09-01")),
      /after the benefit period/,
    );
  });
});
