import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { evaluateUseSoonEvidence, sumReportedUsdRemainders } from "../../src/domain/use-soon/evidence.ts";

const benefit: Parameters<typeof evaluateUseSoonEvidence>[0] = {
  startsOn: "2026-07-01",
  endsOn: "2026-10-01",
  usageState: "partial",
  usedAmount: "60",
  remainingAmount: "40",
  enrollmentRequired: true,
  enrollmentState: "enrolled",
  catalogStatus: "verified",
  catalogVerifiedOn: "2026-07-01",
  catalogNextVerificationOn: "2026-09-15",
  lastReportedOn: "2026-09-10",
  lastReportedAt: "2026-09-10T12:00:00Z",
  usageProvenance: "user_reported",
  usageConfidence: "confirmed",
  timezone: "America/Los_Angeles",
};

const now = new Date("2026-09-16T06:59:59Z");

describe("Use Soon evidence", () => {
  it("includes the review date through midnight in the benefit timezone", () => {
    const current = evaluateUseSoonEvidence(benefit, now);
    assert.equal(current.asOf, "2026-09-15");
    assert.equal(current.supportedRemaining, "40");
    const overdue = evaluateUseSoonEvidence(benefit, new Date("2026-09-16T07:00:00Z"));
    assert.equal(overdue.asOf, "2026-09-16");
    assert.equal(overdue.currentTerms, false);
    assert.equal(overdue.supportedRemaining, null);
  });

  it("requires positive catalog evidence and active enrollment", () => {
    for (const invalid of [
      { catalogStatus: "stale" as const },
      { catalogVerifiedOn: null },
      { catalogVerifiedOn: "2026-09-16" },
      { catalogNextVerificationOn: null },
    ]) {
      const evidence = evaluateUseSoonEvidence({ ...benefit, ...invalid }, now);
      assert.equal(evidence.currentTerms, false);
      assert.equal(evidence.supportedRemaining, null);
    }
    const notEnrolled = evaluateUseSoonEvidence({ ...benefit, enrollmentState: "not_enrolled" }, now);
    assert.equal(notEnrolled.needsEnrollment, true);
    assert.equal(notEnrolled.supportedRemaining, null);
  });

  it("keeps unknown, undated, inferred, and invalidly dated totals out of the subtotal", () => {
    const invalidReports: Array<Partial<typeof benefit>> = [
      { usageState: "unknown", usedAmount: null, remainingAmount: null },
      { lastReportedOn: null },
      { lastReportedAt: null },
      { lastReportedOn: "2026-09-16" },
      { lastReportedOn: "2026-06-30" },
      { lastReportedAt: "2026-09-16T07:00:00Z" },
      { usageProvenance: "transaction_inferred" },
      { usageProvenance: "issuer_reported" },
      { usageConfidence: "unknown" },
    ];
    for (const report of invalidReports) {
      const evidence = evaluateUseSoonEvidence({ ...benefit, ...report }, now);
      assert.equal(evidence.supportedRemaining, null);
      assert.equal(evidence.staleReport, false);
    }
    const explicitZero = evaluateUseSoonEvidence({ ...benefit, usageState: "unused", usedAmount: "0", remainingAmount: "100" }, now);
    assert.equal(explicitZero.supportedRemaining, "100");
  });

  it("applies 21-day and final-week report freshness within the local period", () => {
    const quarter = { ...benefit, catalogNextVerificationOn: "2027-01-01" };
    const firstReport = { ...quarter, lastReportedOn: "2026-09-01", lastReportedAt: "2026-09-01T14:00:00Z" };
    assert.equal(evaluateUseSoonEvidence(firstReport, new Date("2026-09-22T20:00:00Z")).supportedRemaining, "40");
    assert.equal(evaluateUseSoonEvidence(firstReport, new Date("2026-09-23T20:00:00Z")).staleReport, true);
    const beforeFinalWeek = { ...quarter, lastReportedOn: "2026-09-23", lastReportedAt: "2026-09-23T14:00:00Z" };
    assert.equal(evaluateUseSoonEvidence(beforeFinalWeek, new Date("2026-09-24T06:59:59Z")).supportedRemaining, "40");
    const finalWeek = evaluateUseSoonEvidence(beforeFinalWeek, new Date("2026-09-24T07:00:00Z"));
    assert.equal(finalWeek.staleReport, true);
    assert.equal(finalWeek.supportedRemaining, null);
    assert.equal(evaluateUseSoonEvidence(quarter, new Date("2026-10-01T07:00:00Z")).active, false);
  });

  it("sums supported USD remainders without combining currencies or replacing unknown with zero", () => {
    const rows = [
      { unit: "uses", currency: null, supportedRemaining: "100" },
      { unit: "currency", currency: "EUR", supportedRemaining: "100" },
      { unit: "currency", currency: "USD", supportedRemaining: null },
    ];
    assert.equal(sumReportedUsdRemainders(rows), null);
    const zero = { unit: "currency", currency: "USD", supportedRemaining: "0" };
    assert.equal(sumReportedUsdRemainders([...rows, zero]), "0");
    assert.equal(sumReportedUsdRemainders([...rows, zero, { ...zero, supportedRemaining: "0.01" }, { ...zero, supportedRemaining: "40.99" }]), "41");
  });
});
