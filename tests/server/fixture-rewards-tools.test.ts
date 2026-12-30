import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ResyPurchase } from "../../src/domain/benefits/assess-resy-purchase.ts";
import type { ResyAttribution, ResyUsageReport } from "../../src/domain/benefits/resy-evidence.ts";
import {
  createFixtureRewardsTools,
  type FixtureRewardBenefit,
  type FixtureRewardsArguments,
  type FixtureRewardsResult,
} from "../../src/server/rewards/fixture-rewards-tools.ts";

const day = "2027-03-27";
const now = "2027-03-28T02:00:00Z";
const plannedDinner: ResyPurchase = {
  paymentKey: "internal-dinner-payment", alreadyPlanned: true, chargeOn: "2027-03-28", channel: "direct", cost: "70",
  eligibility: { state: "eligible", source: "venue_check", observedOn: day, forChargeOn: "2027-03-28" },
  comparison: null,
};

function report(reportedTotal: string, observedOn = day, provenance: ResyUsageReport["provenance"] = "user_reported"): ResyUsageReport {
  return { reportedTotal, observedOn, recordedAt: `${observedOn}T21:00:00Z`, provenance, confidence: "confirmed" };
}

function benefit(periodId: string, overrides: Partial<FixtureRewardBenefit["evidence"]> = {}): FixtureRewardBenefit {
  return {
    periodId,
    benefitName: `Fictional dining credit ${periodId}`,
    cardName: "Fictional orchard card",
    instructions: "Check the credit against a dinner you already planned.",
    purchases: [{ id: "planned-dinner", plan: plannedDinner }],
    evidence: {
      period: {
        kind: "calendar_quarter", periodKey: "internal-cap-quarter", timezone: "America/Los_Angeles",
        startsOn: "2027-01-01", endsOn: "2027-04-01",
      },
      allowance: "100", currency: "USD",
      terms: { state: "verified", verifiedOn: "2027-01-01", verifiedThrough: "2027-04-01", tockEligibleFrom: null, postingWindowDays: 56 },
      coverage: { state: "complete", source: "user_reported", observedOn: day, coveredThrough: day },
      enrollment: { state: "active", source: "issuer_reported", observedOn: "2027-01-01" },
      reports: [report("40")], attributions: [],
      attention: {
        optedIn: true, enabled: true, leadDays: 7, snoozedUntil: null, dismissedExpiryDueOn: null,
        spendingReminderSent: false, unresolvedFollowUpSent: false,
      },
      ...overrides,
    },
  };
}

const possible: ResyAttribution = {
  kind: "possible", paymentKey: "internal-prior-payment", amount: "20", provenance: "transaction_inferred",
  assignment: { kind: "assigned", transactionOn: "2027-03-24" }, observedOn: day, recordedAt: `${day}T20:00:00Z`,
};

function setup() {
  const actionable = benefit("orchard-quarter");
  const missingEligibility: FixtureRewardBenefit = {
    ...benefit("other-plan-period"),
    purchases: [{ id: "unconfirmed-plan", plan: { ...plannedDinner, eligibility: null } }],
  };
  const alex = { label: "synthetic-alex" };
  const blake = { label: "synthetic-blake" };
  const alexBenefits = [
    actionable,
    benefit("pending", { attributions: [possible] }),
    benefit("catalog-review", { terms: { ...actionable.evidence.terms, verifiedThrough: "2027-03-26" }, enrollment: null }),
    benefit("enrollment-review", { enrollment: null }),
    benefit("fully-used", { reports: [report("100", "2027-01-05", "issuer_reported")] }),
    benefit("stale", { reports: [report("40", "2027-03-15")] }),
    benefit("unknown", { reports: [] }),
    benefit("issuer-only", { reports: [report("40", day, "issuer_reported")] }),
    benefit("conflict", { reports: [report("40"), report("50", day, "issuer_reported")] }),
    benefit("ambiguous", {
      attributions: [{ ...possible, assignment: { kind: "ambiguous", affectedPeriodStarts: ["2026-10-01", "2027-01-01"] } }],
    }),
    benefit("expired", { period: { ...actionable.evidence.period, endsOn: "2027-03-27" } }),
    missingEligibility,
  ];
  const blakeBenefits = [{ ...benefit("blake-only"), purchases: [{ id: "blake-plan", plan: plannedDinner }] }];
  const call = createFixtureRewardsTools(now, new Map([[alex, alexBenefits], [blake, blakeBenefits]]));
  return { call, alex, blake, alexBenefits };
}

type Success = Extract<FixtureRewardsResult, { ok: true }>;
type SuccessValues = { [Result in Success as Result["tool"]]: Result["value"] };
function successful<T extends keyof SuccessValues>(result: FixtureRewardsResult, tool: T): SuccessValues[T] {
  assert.ok(result.ok);
  assert.equal(result.tool, tool);
  return result.value as SuccessValues[T];
}

describe("fixture-only rewards tools", () => {
  it("runs one synthetic tool loop with catalog-first priorities, benefit context and a conditional purchase", () => {
    const { call, alex } = setup();
    const priorities = successful(call(alex, "get_priorities", {} satisfies FixtureRewardsArguments["get_priorities"]), "get_priorities");
    assert.equal(priorities.assessedAt, "2027-03-28T02:00:00.000Z");
    assert.deepEqual(priorities.items.slice(0, 2).map(({ periodId, lastEligibleOn, reason, supportedRemainder }) => [
      periodId, lastEligibleOn, reason, supportedRemainder,
    ]), [["catalog-review", null, "terms_unverified", null], ["enrollment-review", "2027-03-31", "enrollment_unconfirmed", null]]);
    assert.equal(Object.hasOwn(priorities, "reportedUsdSubtotal"), false);
    assert.ok(priorities.items.every(({ periodId }) => !["fully-used", "expired", "blake-only"].includes(periodId)));

    const priority = priorities.items.find(({ periodId }) => periodId === "orchard-quarter");
    assert.ok(priority);
    assert.deepEqual([priority.asOf, priority.lastEligibleOn, priority.reason, priority.supportedRemainder],
      [day, "2027-03-31", "review_planned_purchase", "60"]);
    assert.match(priority.explanation, /already planned/);

    const details = successful(call(alex, "get_benefit", { periodId: priority.periodId }), "get_benefit");
    assert.deepEqual([details.endsOn, details.allowance, details.basis.usage, details.basis.coverage?.coveredThrough],
      ["2027-04-01", "100", "user_reported", day]);
    assert.equal(details.usage?.recordedAt, `${day}T21:00:00.000Z`);

    const purchaseArgs = { periodId: details.periodId, purchaseId: "planned-dinner" } satisfies FixtureRewardsArguments["assess_purchase"];
    const purchase = successful(call(alex, "assess_purchase", purchaseArgs), "assess_purchase");
    assert.deepEqual([purchase.decision, purchase.supportedRemainder, purchase.conditionalCredit, purchase.conditionalNetCost],
      ["ACT", "60", "60", "10"]);
    assert.deepEqual(purchase.plan, { chargeOn: "2027-03-28", channel: "direct", cost: "70" });
    assert.equal(purchase.eligibility?.source, "venue_check");
    assert.match(purchase.explanation, /Recheck eligibility/);
    assert.doesNotMatch(JSON.stringify([priorities, details, purchase]), /internal-|synthetic-|paymentKey|attributions|purchases|SpendingReminderSent/i);
  });

  it("keeps terminal zero, unknown, stale, conflict and pending observations distinct", () => {
    const { call, alex } = setup();
    for (const [periodId, reason, remainder, ifCreditPosts, observed] of [
      ["fully-used", "allowance_exhausted", "0", null, "2027-01-05"],
      ["unknown", "usage_missing", null, null, null],
      ["stale", "usage_stale", null, null, "2027-03-15"],
      ["ambiguous", "uncertain_period", null, null, day],
      ["conflict", "usage_conflict", null, null, day],
      ["pending", "credit_pending", "60", "40", day],
    ]) {
      const detail = successful(call(alex, "get_benefit", { periodId }), "get_benefit");
      assert.deepEqual([detail.reason, detail.supportedRemainder, detail.conditionalRemainder, detail.usage?.observedOn ?? null],
        [reason, remainder, ifCreditPosts, observed]);
      if (periodId === "fully-used") {
        assert.deepEqual([detail.usage?.reportedTotal, detail.usage?.confidence, detail.basis.usage], ["100", "confirmed", "issuer_reported"]);
      }
      if (periodId === "conflict") {
        assert.deepEqual(detail.conflicts.map(({ reportedTotal, provenance }) => [reportedTotal, provenance]), [["40", "user_reported"]]);
      }
    }
    const priorities = successful(call(alex, "get_priorities", {}), "get_priorities");
    for (const [id, reason, supported, conditional] of [
      ["stale", "usage_stale", null, null], ["issuer-only", "manual_report_needed", null, null], ["pending", "credit_pending", "60", "40"],
    ]) {
      const item = priorities.items.find(({ periodId }) => periodId === id);
      assert.deepEqual([item?.reason, item?.supportedRemainder, item?.conditionalRemainder], [reason, supported, conditional]);
    }
    const pending = successful(call(alex, "assess_purchase", { periodId: "pending", purchaseId: "planned-dinner" }), "assess_purchase");
    assert.deepEqual([pending.decision, pending.conditionalCredit, pending.attention.followUpOn], ["WAIT", null, "2027-05-19"]);
    const unconfirmed = successful(call(alex, "assess_purchase", { periodId: "other-plan-period", purchaseId: "unconfirmed-plan" }), "assess_purchase");
    assert.deepEqual([unconfirmed.decision, unconfirmed.reason, unconfirmed.conditionalCredit], ["UNKNOWN", "eligibility_unconfirmed", null]);
  });

  it("scopes both identities and hides cross-owner references behind the missing-reference result", () => {
    const { call, alex, blake } = setup();
    for (const principal of [undefined, null, {}, { ...alex }, "synthetic-alex"]) {
      assert.deepEqual(call(principal, "get_priorities", {}), { ok: false, error: "unauthorized" });
    }
    assert.deepEqual(successful(call(blake, "get_priorities", {}), "get_priorities").items.map(({ periodId }) => periodId), ["blake-only"]);
    assert.equal(successful(call(blake, "get_benefit", { periodId: "blake-only" }), "get_benefit").periodId, "blake-only");
    const missing = { ok: false, error: "not_found" };
    assert.deepEqual(call(blake, "get_benefit", { periodId: "orchard-quarter" }), missing);
    assert.deepEqual(call(alex, "get_benefit", { periodId: "blake-only" }), missing);
    assert.deepEqual(call(alex, "get_benefit", { periodId: "nonexistent" }), missing);
    assert.deepEqual(call(alex, "assess_purchase", { periodId: "blake-only", purchaseId: "blake-plan" }), missing);
    assert.deepEqual(call(alex, "assess_purchase", { periodId: "orchard-quarter", purchaseId: "blake-plan" }), missing);
    assert.deepEqual(call(alex, "assess_purchase", { periodId: "orchard-quarter", purchaseId: "nonexistent" }), missing);
  });

  it("rejects unsupported tool names, malformed references and caller-supplied scope or evidence", () => {
    const { call, alex } = setup();
    assert.deepEqual(call(alex, "book_reservation", {}), { ok: false, error: "unknown_tool" });
    assert.deepEqual(call(alex, "dismiss_reminder", {}), { ok: false, error: "unknown_tool" });
    const invalid = { ok: false, error: "invalid_arguments" };
    for (const extra of ["ownerId", "accountId", "principal", "now", "coverage", "terms", "eligibility", "cost"]) {
      const field = { [extra]: "untrusted" };
      assert.deepEqual(call(alex, "get_priorities", field), invalid);
      assert.deepEqual(call(alex, "get_benefit", { periodId: "orchard-quarter", ...field }), invalid);
      assert.deepEqual(call(alex, "assess_purchase", { periodId: "orchard-quarter", purchaseId: "planned-dinner", ...field }), invalid);
    }
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    let accessorInvoked = false;
    const accessor = { get periodId() { accessorInvoked = true; return "orchard-quarter"; } };
    for (const malformed of [undefined, null, "{}", [], {}, { periodID: "orchard-quarter" }, { periodId: "" },
      { periodId: 7 }, { periodId: " orchard-quarter" }, { periodId: "A".repeat(65) },
      { periodId: "orchard-quarter", [Symbol()]: true }, Object.create({ periodId: "orchard-quarter" }), accessor, proxy]) {
      assert.deepEqual(call(alex, "get_benefit", malformed), invalid);
    }
    assert.equal(accessorInvoked, false);
    assert.deepEqual(call(alex, "assess_purchase", { periodId: "orchard-quarter" }), invalid);
  });

  it("replays due decisions without consuming reminders or leaking mutable fixture references", () => {
    const { call, alex, alexBenefits } = setup();
    const args = { periodId: "orchard-quarter", purchaseId: "planned-dinner" };
    const before = structuredClone(alexBenefits);
    const baseline = successful(call(alex, "assess_purchase", args), "assess_purchase");
    assert.equal(baseline.attention.spendingReminder, "due");
    successful(call(alex, "get_priorities", {}), "get_priorities");
    successful(call(alex, "get_benefit", { periodId: args.periodId }), "get_benefit");
    const replay = successful(call(alex, "assess_purchase", args), "assess_purchase");
    assert.deepEqual(replay, baseline);
    assert.deepEqual(alexBenefits, before);
    replay.attention.spendingReminder = "cancel";
    replay.basis.terms.verifiedOn = null;
    alexBenefits[0]!.evidence.attention!.spendingReminderSent = true;
    assert.deepEqual(successful(call(alex, "assess_purchase", args), "assess_purchase"), baseline);
  });

  it("rejects ambiguous fixture references before exposing any tools", () => {
    const principal = {};
    const credit = benefit("orchard-quarter");
    assert.throws(() => createFixtureRewardsTools(now, new Map([[principal, [credit, credit]]])), /Duplicate fixture reference/);
    const duplicatePurchase = { ...credit, purchases: [...credit.purchases, ...credit.purchases] };
    assert.throws(() => createFixtureRewardsTools(now, new Map([[principal, [duplicatePurchase]]])), /Duplicate fixture reference/);
  });
});
