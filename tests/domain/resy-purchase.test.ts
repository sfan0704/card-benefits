import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assessResyPurchase, type ResyAssessmentInput, type ResyPurchase } from "../../src/domain/benefits/assess-resy-purchase.ts";
import type { FixedBenefitPeriod } from "../../src/domain/benefits/periods.ts";
import type { ResyAttribution, ResyUsageReport } from "../../src/domain/benefits/resy-evidence.ts";
import { addDays } from "../../src/domain/shared/plain-date.ts";

const quarter: FixedBenefitPeriod = {
  kind: "calendar_quarter", periodKey: "fictional-2027-q1", timezone: "America/Los_Angeles",
  startsOn: "2027-01-01", endsOn: "2027-04-01",
};
const priorQuarter: FixedBenefitPeriod = {
  ...quarter, periodKey: "fictional-2026-q4", startsOn: "2026-10-01", endsOn: "2027-01-01",
};

function report(observedOn: string, reportedTotal: string, overrides: Partial<ResyUsageReport> = {}): ResyUsageReport {
  return { observedOn, reportedTotal, recordedAt: `${observedOn}T19:00:00Z`, provenance: "user_reported", confidence: "confirmed", ...overrides };
}

function proposal(date: string, overrides: Partial<ResyPurchase> = {}): ResyPurchase {
  return {
    paymentKey: "planned-dinner", alreadyPlanned: true, chargeOn: date, channel: "direct", cost: "70",
    eligibility: { state: "eligible", source: "venue_check", observedOn: date, forChargeOn: date },
    comparison: null, ...overrides,
  };
}

function snapshot(date = "2027-03-27", overrides: Partial<ResyAssessmentInput> = {}): ResyAssessmentInput {
  return {
    now: `${date}T21:00:00Z`, allowance: "100", currency: "USD", period: quarter,
    terms: { state: "verified", verifiedOn: "2026-09-10", verifiedThrough: "2027-12-31", tockEligibleFrom: "2026-09-15", postingWindowDays: 56 },
    coverage: { state: "complete", source: "user_reported", observedOn: date, coveredThrough: date },
    enrollment: { state: "active", source: "issuer_reported", observedOn: "2026-09-10" },
    reports: [report(date, "0")], attributions: [], purchase: proposal(date),
    attention: {
      optedIn: true, enabled: true, leadDays: 7, snoozedUntil: null, dismissedExpiryDueOn: null,
      spendingReminderSent: false, unresolvedFollowUpSent: false,
    },
    ...overrides,
  };
}

function fact(
  kind: ResyAttribution["kind"],
  paymentKey: string,
  amount: string,
  transactionOn = "2027-03-22",
  observedOn = "2027-03-27",
): ResyAttribution {
  const identity = { paymentKey, amount, observedOn, recordedAt: `${observedOn}T18:00:00Z`, assignment: { kind: "assigned", transactionOn } as const };
  return kind === "reversal"
    ? { ...identity, kind, provenance: "issuer_reported" }
    : { ...identity, kind, provenance: "transaction_inferred" };
}

describe("fictional Resy purchase evidence", () => {
  it("distinguishes a dated explicit zero from missing or undated usage", () => {
    const input = snapshot();
    const result = assessResyPurchase(input);
    assert.deepEqual([result.decision, result.usage?.reportedTotal, result.basis.usage, result.supportedRemainder, result.conditionalCredit], [
      "ACT", "0", "user_reported", "100", "70",
    ]);
    assert.equal(result.assessedAt, "2027-03-27T21:00:00.000Z");
    for (const reports of [[], [{ ...input.reports[0]!, observedOn: null }]]) {
      const unknown = assessResyPurchase({ ...input, reports });
      assert.deepEqual([unknown.decision, unknown.reason, unknown.allowance, unknown.supportedRemainder, unknown.attention.spendingReminder],
        ["UNKNOWN", "usage_missing", "100", null, "suppress"]);
    }
    const corrected = assessResyPurchase({ ...input, reports: [
      { ...report("2027-03-26", "40"), observedOn: null }, ...input.reports,
    ] });
    assert.deepEqual([corrected.decision, corrected.usage?.reportedTotal], ["ACT", "0"]);
  });

  it("applies 7-, 21- and 30-day freshness limits and keeps stale totals visible", () => {
    const asOf = "2027-02-15";
    for (const [period, age] of [
      [{ ...quarter, kind: "calendar_month", startsOn: "2027-02-01", endsOn: "2027-03-01" }, 7],
      [quarter, 21],
      [{ ...quarter, kind: "calendar_year", endsOn: "2028-01-01" }, 30],
    ] as const) {
      const fresh = assessResyPurchase(snapshot(asOf, { period, reports: [report(addDays(asOf, -age), "20")] }));
      assert.equal(fresh.decision, "ACT");
      const stale = assessResyPurchase(snapshot(asOf, { period, reports: [report(addDays(asOf, -age - 1), "20")] }));
      assert.deepEqual([stale.reason, stale.usage?.reportedTotal, stale.supportedRemainder, stale.attention.spendingReminder],
        ["usage_stale", "20", null, "suppress"]);
    }
  });

  it("changes freshness and quarter membership at local midnight", () => {
    const reports = [report("2027-03-24", "60")];
    assert.equal(assessResyPurchase(snapshot("2027-03-24", { now: "2027-03-25T06:59:59Z", reports })).decision, "ACT");
    const stale = assessResyPurchase(snapshot("2027-03-25", { now: "2027-03-25T07:00:00Z", reports }));
    assert.deepEqual([stale.asOf, stale.reason, stale.supportedRemainder], ["2027-03-25", "usage_stale", null]);
    const stillActive = assessResyPurchase(snapshot("2027-03-31", { now: "2027-04-01T06:59:59Z" }));
    assert.equal(stillActive.attention.spendingReminder, "due");
    const rollover = assessResyPurchase(snapshot("2027-03-31", { now: "2027-04-01T07:00:00Z" }));
    assert.deepEqual([rollover.asOf, rollover.reason, rollover.attention.spendingReminder], ["2027-04-01", "period_inactive", "cancel"]);
    const newPeriod = { ...quarter, periodKey: "fictional-2027-q2", startsOn: "2027-04-01", endsOn: "2027-07-01" };
    assert.equal(assessResyPurchase(snapshot("2027-04-01", { period: newPeriod, reports: [] })).reason, "usage_missing");
  });

  it("selects the latest correction per source, keeps precedence and reports all current conflicts deterministically", () => {
    const currentOwner = report("2027-03-27", "40");
    const issuer = report("2027-03-26", "60", { provenance: "issuer_reported" });
    const inferred = report("2027-03-27", "25", { provenance: "transaction_inferred", confidence: "high" });
    const reports = [
      report("2027-03-22", "60"), currentOwner, issuer, inferred,
      { ...currentOwner, recordedAt: "2027-03-27T12:00:00-07:00" },
    ];
    const result = assessResyPurchase(snapshot("2027-03-27", { reports }));
    assert.equal(result.usage?.reportedTotal, "60");
    assert.deepEqual(result.conflicts.map((entry) => entry.reportedTotal).sort(), ["25", "40"]);
    assert.deepEqual([result.decision, result.reason, result.supportedRemainder], ["UNKNOWN", "usage_conflict", null]);
    assert.deepEqual(assessResyPurchase(snapshot("2027-03-27", { reports: reports.toReversed() })), result);
    const corrected = { ...currentOwner, reportedTotal: "60", recordedAt: "2027-03-27T20:00:00Z" };
    assert.equal(assessResyPurchase(snapshot("2027-03-27", { reports: [...reports.filter((item) => item !== inferred), corrected] })).supportedRemainder, "40");
    for (const tied of [
      { ...currentOwner, reportedTotal: "45" },
      { ...currentOwner, observedOn: "2027-03-24" },
      { ...currentOwner, confidence: "unknown" as const },
    ]) {
      const reports = [currentOwner, tied];
      const result = assessResyPurchase(snapshot("2027-03-27", { reports }));
      assert.deepEqual([result.reason, result.supportedRemainder, result.attention.spendingReminder], ["usage_conflict", null, "suppress"]);
      assert.deepEqual(assessResyPurchase(snapshot("2027-03-27", { reports: reports.toReversed() })), result);
    }
  });

  it("waits on a separate possible credit and replaces duplicate estimates with matched credit once", () => {
    const posted = fact("credit", "earlier-meal", "60");
    const estimate = fact("possible", "deposit-and-final-bill", "25");
    const attributions = [posted, estimate, { ...estimate, recordedAt: "2027-03-27T13:00:00-07:00" }];
    const waiting = assessResyPurchase(snapshot("2027-03-27", { reports: [], attributions }));
    assert.deepEqual([waiting.decision, waiting.basis.usage, waiting.supportedRemainder, waiting.conditionalRemainder,
      waiting.attention.spendingReminder, waiting.attention.unresolvedFollowUp], ["WAIT", "matched_credits_inferred", "40", "15", "suppress", "watch"]);
    const credit = fact("credit", estimate.paymentKey, "25.00");
    const matched = [...attributions, credit, { ...credit, amount: "25", recordedAt: "2027-03-27T20:00:00Z" }];
    const separate = assessResyPurchase(snapshot("2027-03-27", { reports: [], attributions: matched }));
    assert.deepEqual([separate.decision, separate.usage?.reportedTotal, separate.supportedRemainder, separate.attention.unresolvedFollowUp],
      ["ACT", "85", "15", "none"]);
    const same = assessResyPurchase(snapshot("2027-03-27", { reports: [], attributions: matched,
      purchase: proposal("2027-03-27", { paymentKey: credit.paymentKey }) }));
    assert.equal(same.reason, "purchase_attributed");
  });

  it("shares the cap across distinct payments, keeps supported terminal zero and cancels attention", () => {
    const attributions = [fact("credit", "main-card-meal", "60"), fact("credit", "additional-card-meal", "40"),
      fact("possible", "another-meal", "30")];
    const full = assessResyPurchase(snapshot("2027-03-27", { reports: [], attributions }));
    assert.deepEqual([full.decision, full.reason, full.usage?.reportedTotal, full.supportedRemainder,
      full.attention.spendingReminder, full.attention.unresolvedFollowUp], ["SKIP", "allowance_exhausted", "100", "0", "cancel", "none"]);
    const olderFullReport = assessResyPurchase(snapshot("2027-03-27", { reports: [report("2027-01-03", "100")] }));
    assert.equal(olderFullReport.supportedRemainder, "0");
    const aboveCap = assessResyPurchase(snapshot("2027-03-27", { reports: [], attributions: [...attributions, fact("credit", "extra", "1")] }));
    assert.equal(aboveCap.reason, "invalid_evidence");
  });

  it("does not promote incomplete matched-credit coverage or a stand-alone inferred usage report", () => {
    const credit = fact("credit", "observed-meal", "60");
    const input = snapshot("2027-03-27", { reports: [], attributions: [credit] });
    const incomplete = assessResyPurchase({ ...input, coverage: { ...input.coverage!, state: "incomplete" } });
    assert.deepEqual([incomplete.reason, incomplete.usage?.reportedTotal, incomplete.supportedRemainder, incomplete.attention.spendingReminder],
      ["coverage_incomplete", "60", null, "suppress"]);
    for (const coverage of [null, { ...input.coverage!, coveredThrough: "2027-03-26" }]) {
      assert.equal(assessResyPurchase({ ...input, coverage }).reason, "coverage_incomplete");
    }
    const inferred = report("2027-03-27", "60", { provenance: "transaction_inferred", confidence: "confirmed" });
    const unverified = assessResyPurchase({ ...input, reports: [inferred], attributions: [] });
    assert.deepEqual([unverified.reason, unverified.basis.usage, unverified.supportedRemainder], ["usage_unconfirmed", "unverified_inference", null]);
    const conflicts = assessResyPurchase({ ...input, reports: [report("2027-03-27", "20")] });
    assert.deepEqual([conflicts.reason, conflicts.usage?.reportedTotal, conflicts.conflicts[0]?.reportedTotal], ["usage_conflict", "20", "60"]);
    const contradictsMatch = assessResyPurchase({ ...input, reports: [
      report("2027-03-27", "60", { provenance: "issuer_reported" }), { ...inferred, reportedTotal: "40" },
    ] });
    assert.deepEqual([contradictsMatch.reason, contradictsMatch.conflicts[0]?.reportedTotal], ["usage_conflict", "40"]);
  });

  it("assigns delayed credits by merchant transaction date, checking contradictions before filtering either quarter", () => {
    const later = fact("credit", "holiday-dinner", "25", "2026-12-31", "2027-01-03");
    const moved = fact("credit", "holiday-dinner", "25", "2027-01-01", "2027-01-03");
    const undecided: ResyAttribution = { ...later, kind: "possible", provenance: "transaction_inferred", observedOn: "2027-01-02",
      recordedAt: "2027-01-02T19:00:00Z", assignment: { kind: "ambiguous", affectedPeriodStarts: [priorQuarter.startsOn, quarter.startsOn] } };
    const date = "2027-01-03";
    for (const period of [priorQuarter, quarter]) {
      for (const attributions of [[undecided], [later, moved]]) {
        const unknown = assessResyPurchase(snapshot(date, { period, reports: [], attributions }));
        assert.deepEqual([unknown.reason, unknown.supportedRemainder, unknown.attention.spendingReminder],
          ["uncertain_period", null, period === priorQuarter ? "cancel" : "suppress"]);
      }
    }
    const december = assessResyPurchase(snapshot(date, { period: priorQuarter, reports: [], attributions: [later, undecided] }));
    assert.deepEqual([december.reason, december.usage?.observedOn, december.usage?.reportedTotal], ["period_inactive", date, "25"]);
    const january = assessResyPurchase(snapshot(date, { reports: [], attributions: [later, undecided] }));
    assert.deepEqual([january.reason, january.usage, january.supportedRemainder], ["usage_missing", null, null]);
    assert.equal(assessResyPurchase(snapshot(date, { reports: [], attributions: [moved] })).supportedRemainder, "75");
  });

  it("never reopens value from a refund or removed match alone and counts a linked issuer reversal once", () => {
    const posted = fact("credit", "first-meal", "60");
    const credit = fact("credit", "second-meal", "25");
    const refund = fact("refund", credit.paymentKey, "75");
    const removed = fact("removed_match", credit.paymentKey, "25");
    const reversal = fact("reversal", credit.paymentKey, "25");
    for (const unresolved of [refund, removed]) {
      const suspended = assessResyPurchase(snapshot("2027-03-27", { reports: [], attributions: [posted, credit, unresolved] }));
      assert.deepEqual([suspended.reason, suspended.usage?.reportedTotal, suspended.supportedRemainder, suspended.attention.spendingReminder],
        ["pending_adjustment", "85", null, "suppress"]);
    }
    const reopened = assessResyPurchase(snapshot("2027-03-27", { reports: [], attributions: [posted, credit, refund, reversal, reversal] }));
    assert.deepEqual([reopened.usage?.reportedTotal, reopened.supportedRemainder], ["60", "40"]);
    const partial = assessResyPurchase(snapshot("2027-03-27", { reports: [], attributions: [posted, credit, { ...reversal, amount: "10" }] }));
    assert.equal(partial.supportedRemainder, "25");
    for (const attributions of [[posted, reversal], [posted, credit, { ...reversal, amount: "26" }], [credit, { ...credit, amount: "24" }]]) {
      assert.equal(assessResyPurchase(snapshot("2027-03-27", { reports: [], attributions })).reason, "invalid_evidence");
    }
  });
});

describe("fictional Resy purchase gates and attention", () => {
  it("requires positively dated terms and active enrollment, even after an activation request has aged", () => {
    const input = snapshot();
    for (const terms of [{ ...input.terms, verifiedThrough: null }, { ...input.terms, verifiedThrough: "2027-03-26" }]) {
      assert.equal(assessResyPurchase({ ...input, terms }).reason, "terms_unverified");
    }
    const enrollment = { ...input.enrollment!, state: "requested" as const, observedOn: "2027-03-01" };
    assert.equal(assessResyPurchase({ ...input, enrollment }).reason, "enrollment_unconfirmed");
    assert.equal(assessResyPurchase({ ...input, enrollment: { ...enrollment, state: "active" } }).decision, "ACT");
    const expiredBeforeCharge = proposal("2027-03-28");
    assert.equal(assessResyPurchase({ ...input, terms: { ...input.terms, verifiedThrough: "2027-03-27" },
      purchase: expiredBeforeCharge }).reason, "terms_unverified");
  });

  it("uses the supplied Tock effective date and eligibility at purchase, and skips a free reservation", () => {
    const thirdQuarter = { ...quarter, periodKey: "fictional-2026-q3", startsOn: "2026-07-01", endsOn: "2026-10-01" };
    for (const [date, decision] of [["2026-09-14", "SKIP"], ["2026-09-15", "ACT"]]) {
      const purchase = proposal(date!, { channel: "direct_tock" });
      const input = snapshot(date, { purchase, period: thirdQuarter });
      assert.equal(assessResyPurchase(input).decision, decision);
      if (decision === "ACT") {
        assert.equal(assessResyPurchase({ ...input, terms: { ...input.terms, tockEligibleFrom: null } }).reason, "terms_unverified");
        assert.equal(assessResyPurchase({ ...input, purchase: { ...purchase, cost: "0", eligibility: null } }).reason, "no_payment");
        assert.equal(assessResyPurchase({ ...input, purchase: { ...purchase, eligibility: null } }).reason, "eligibility_unconfirmed");
        assert.equal(assessResyPurchase({ ...input, purchase: { ...purchase, eligibility: { ...purchase.eligibility!, state: "ineligible" } } }).reason,
          "purchase_ineligible");
        assert.equal(assessResyPurchase({ ...input, purchase: { ...purchase, eligibility: { ...purchase.eligibility!, forChargeOn: "2026-09-16" } } }).reason,
          "eligibility_unconfirmed");
      }
    }
    const input = snapshot();
    assert.equal(assessResyPurchase({ ...input, purchase: null }).reason, "no_purchase");
    assert.equal(assessResyPurchase({ ...input, purchase: proposal("2027-03-26") }).reason, "purchase_outside_period");
    assert.equal(assessResyPurchase({ ...input, purchase: proposal("2027-03-27", { channel: "other" }) }).reason, "purchase_ineligible");
    assert.equal(assessResyPurchase({ ...input, purchase: proposal("2027-03-27", { channel: "resy_pay" }) }).decision, "ACT");
  });

  it("compares best-case net cost and does not recommend a new or more expensive purchase", () => {
    const purchase = proposal("2027-03-27", { cost: "140", comparison: { originalCost: "25" } });
    const input = snapshot("2027-03-27", { purchase });
    const upsell = assessResyPurchase(input);
    assert.deepEqual([upsell.decision, upsell.reason, upsell.conditionalCredit, upsell.conditionalNetCost], ["SKIP", "replacement_costs_more", "100", "40"]);
    const unknown = assessResyPurchase({ ...input, purchase: { ...purchase, comparison: { originalCost: null } } });
    assert.deepEqual([unknown.reason, unknown.conditionalNetCost, unknown.attention.spendingReminder], ["comparison_unknown", "40", "suppress"]);
    assert.equal(assessResyPurchase({ ...input, purchase: { ...purchase, comparison: { originalCost: "40" } } }).decision, "ACT");
    assert.equal(assessResyPurchase({ ...input, purchase: { ...purchase, alreadyPlanned: false, comparison: null } }).reason, "purchase_unplanned");
  });

  it("returns read-only expiry attention at the lead boundary and honors controls and prior delivery", () => {
    const input = snapshot("2027-03-27");
    assert.ok(input.attention);
    const original = structuredClone(input);
    assert.equal(assessResyPurchase({ ...input, attention: { ...input.attention, leadDays: 3 } }).attention.spendingReminder, "suppress");
    assert.equal(assessResyPurchase({ ...input, attention: { ...input.attention, leadDays: 4 } }).attention.spendingReminder, "due");
    assert.equal(assessResyPurchase(input).attention.spendingReminder, "due");
    assert.deepEqual(input, original);
    for (const override of [
      { optedIn: false }, { enabled: false }, { snoozedUntil: "2027-03-28" }, { dismissedExpiryDueOn: "2027-03-31" },
      { spendingReminderSent: true }, { leadDays: -1 },
    ]) {
      const result = assessResyPurchase({ ...input, attention: { ...input.attention, ...override } });
      assert.deepEqual([result.decision, result.attention.spendingReminder], ["ACT", "suppress"]);
    }
  });

  it("offers one unresolved follow-up after eight local weeks, without turning a timeout into usage evidence", () => {
    const attributions = [fact("possible", "unresolved-dinner", "25", "2026-12-31", "2027-01-03")];
    const input = snapshot("2027-02-24", { now: "2027-02-25T07:59:59Z", period: priorQuarter, reports: [], attributions });
    const watch = assessResyPurchase(input);
    assert.deepEqual(watch.attention, { spendingReminder: "cancel", unresolvedFollowUp: "watch", followUpOn: "2027-02-25" });
    const later = { ...input, now: "2027-02-25T08:00:00Z" };
    const due = assessResyPurchase(later);
    assert.deepEqual([due.attention.unresolvedFollowUp, due.usage, due.supportedRemainder, due.conditionalRemainder], ["due", null, null, null]);
    assert.ok(input.attention);
    for (const override of [{ optedIn: false }, { enabled: false }, { snoozedUntil: "2027-02-26" }, { unresolvedFollowUpSent: true }]) {
      assert.equal(assessResyPurchase({ ...later, attention: { ...input.attention, ...override } }).attention.unresolvedFollowUp, "watch");
    }
    const matched = fact("credit", "unresolved-dinner", "25", "2026-12-31", "2027-02-24");
    assert.equal(assessResyPurchase({ ...later, attributions: [...attributions, matched] }).attention.unresolvedFollowUp, "none");
  });

  it("rejects invalid clocks, dates, currency amounts, evidence and future recordings conservatively", () => {
    const date = "2027-03-27";
    const input = snapshot(date);
    for (const overrides of [
      { now: "2027-03-27T21:00:00" }, { now: "2027-03-27T24:00:00Z" }, { allowance: "0" }, { allowance: "100.001" },
      { period: { ...quarter, startsOn: "2027-02-29" } }, { period: { ...quarter, timezone: "Unknown/Zone" } },
      { reports: [report(date, "101")] }, { reports: [report(date, "60", { recordedAt: "2027-03-27T22:00:00Z" })] },
      { reports: [report(date, "60", { recordedAt: "2027-03-27T05:00:00Z" })] },
      { purchase: proposal(date, { paymentKey: "" }) }, { purchase: proposal(date, { cost: "-1" }) },
      { terms: { ...input.terms, postingWindowDays: 0 } }, { attributions: [fact("possible", "bad-amount", "0")] },
      { attributions: [fact("possible", "future-dinner", "10", "2027-03-28")] },
    ] satisfies Partial<ResyAssessmentInput>[]) {
      const invalid = assessResyPurchase({ ...input, ...overrides });
      assert.deepEqual([invalid.decision, invalid.reason, invalid.supportedRemainder, invalid.attention.spendingReminder, invalid.attention.unresolvedFollowUp],
        ["UNKNOWN", "invalid_evidence", null, "suppress", "none"]);
    }
  });
});
