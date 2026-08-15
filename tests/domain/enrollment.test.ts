import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createBenefitEnrollmentEvent,
  deriveBenefitEnrollment,
  type BenefitEnrollmentTerms,
} from "../../src/domain/benefits/enrollment.ts";

const terms: BenefitEnrollmentTerms = {
  benefitId: "airline-credit",
  enrollmentRequired: true,
  selectionRequired: true,
  allowedOptionIds: ["airline-a", "airline-b"],
};

function metadata(id: string, day = "2026-08-02") {
  return { id, occurredOn: day, recordedAt: `${day}T12:00:00.000Z` };
}

describe("manual benefit enrollment", () => {
  it("starts unknown when enrollment is required", () => {
    assert.deepEqual(deriveBenefitEnrollment(terms, [], "2026-08-02"), {
      state: "unknown",
      selectedOptionId: null,
      lastReportedOn: null,
    });
  });

  it("requires an allowlisted selection after reporting enrollment", () => {
    const enrolled = createBenefitEnrollmentEvent(terms, "set_enrolled", metadata("enrolled"));
    const selected = createBenefitEnrollmentEvent(terms, "select_option", metadata("selected", "2026-08-03"), "airline-b");

    assert.equal(deriveBenefitEnrollment(terms, [enrolled], "2026-08-02").state, "selection_required");
    assert.deepEqual(deriveBenefitEnrollment(terms, [enrolled, selected], "2026-08-03"), {
      state: "enrolled",
      selectedOptionId: "airline-b",
      lastReportedOn: "2026-08-03",
    });
  });

  it("provides an option-not-listed state without accepting arbitrary option text", () => {
    const fallback = createBenefitEnrollmentEvent(terms, "option_not_listed", metadata("fallback"));

    assert.equal(deriveBenefitEnrollment(terms, [fallback], "2026-08-02").state, "option_not_listed");
    assert.throws(
      () => createBenefitEnrollmentEvent(terms, "select_option", metadata("unknown-option"), "airline-not-reviewed"),
      /selects an unknown option/,
    );
  });

  it("corrects state by appending another report", () => {
    const selected = createBenefitEnrollmentEvent(terms, "select_option", metadata("selected"), "airline-a");
    const corrected = createBenefitEnrollmentEvent(terms, "set_not_enrolled", metadata("corrected", "2026-08-03"));

    assert.equal(deriveBenefitEnrollment(terms, [selected, corrected], "2026-08-03").state, "not_enrolled");
    assert.equal(selected.selectedOptionId, "airline-a");
  });

  it("keeps later reports out of historical snapshots", () => {
    const enrolled = createBenefitEnrollmentEvent(terms, "set_enrolled", metadata("enrolled", "2026-08-03"));

    assert.equal(deriveBenefitEnrollment(terms, [enrolled], "2026-08-02").state, "unknown");
    assert.equal(deriveBenefitEnrollment(terms, [enrolled], "2026-08-03").state, "selection_required");
  });

  it("returns not-required and rejects invented enrollment history", () => {
    const notRequired = { ...terms, enrollmentRequired: false, selectionRequired: false, allowedOptionIds: [] };
    assert.equal(deriveBenefitEnrollment(notRequired, [], "2026-08-02").state, "not_required");
    const event = createBenefitEnrollmentEvent(notRequired, "set_enrolled", metadata("invented"));
    assert.throws(() => deriveBenefitEnrollment(notRequired, [event], "2026-08-02"), /cannot have enrollment events/);
  });

  it("rejects inconsistent catalog terms and duplicate events", () => {
    assert.throws(
      () => deriveBenefitEnrollment({ ...terms, enrollmentRequired: false }, [], "2026-08-02"),
      /cannot require selection without enrollment/,
    );
    const event = createBenefitEnrollmentEvent(terms, "set_not_enrolled", metadata("same"));
    assert.throws(() => deriveBenefitEnrollment(terms, [event, event], "2026-08-02"), /Duplicate enrollment event id/);
  });
});
