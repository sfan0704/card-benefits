import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  calculateAnnualReview,
  type AnnualReviewCalculation,
  type AnnualReviewValueItem,
} from "../../src/domain/annual-review/calculate.ts";

function item(overrides: Partial<AnnualReviewValueItem> & Pick<AnnualReviewValueItem, "id">): AnnualReviewValueItem {
  return {
    label: "Example benefit",
    kind: "recurring",
    inclusion: "included",
    value: "100",
    ...overrides,
  };
}

describe("annual card review calculation", () => {
  it("compares recurring value with the recurring annual fee", () => {
    const result = calculateAnnualReview("695.00", [
      item({ id: "entertainment", value: "300" }),
      item({ id: "airline", value: "200" }),
      item({ id: "rideshare", value: "200" }),
    ]);

    assert.deepEqual(result, {
      annualFee: "695",
      recurringIncludedValue: "700",
      netRecurringEstimate: "5",
      firstYearOnlyValue: "0",
      oneTimeCurrentYearValue: "0",
      unknownRecurringItemIds: [],
      excludedItemIds: [],
      completeness: "complete",
    });
  });

  it("keeps welcome-offer and one-time value separate from the recurring comparison", () => {
    const result = calculateAnnualReview("95", [
      item({ id: "recurring", value: "50" }),
      item({ id: "welcome", kind: "first_year_only", value: "750" }),
      item({ id: "retention", kind: "one_time_current_year", value: "100" }),
    ]);

    assert.equal(result.netRecurringEstimate, "-45");
    assert.equal(result.firstYearOnlyValue, "750");
    assert.equal(result.oneTimeCurrentYearValue, "100");
  });

  it("marks the recurring estimate incomplete when a recurring value is unknown", () => {
    const result = calculateAnnualReview("95", [
      item({ id: "known", value: "50" }),
      item({ id: "unknown", inclusion: "unknown", value: null }),
      item({ id: "not-valued", inclusion: "included", value: null }),
    ]);

    assert.equal(result.recurringIncludedValue, "50");
    assert.equal(result.netRecurringEstimate, "-45");
    assert.deepEqual(result.unknownRecurringItemIds, ["unknown", "not-valued"]);
    assert.equal(result.completeness, "has_unknowns");
  });

  it("excludes benefits the user cannot or does not expect to use", () => {
    const result = calculateAnnualReview("95", [
      item({ id: "usable", value: "50" }),
      item({ id: "excluded", inclusion: "excluded", value: "500" }),
    ]);

    assert.equal(result.recurringIncludedValue, "50");
    assert.deepEqual(result.excludedItemIds, ["excluded"]);
  });

  it("returns evidence for a user decision but never a keep-or-close recommendation", () => {
    const result: AnnualReviewCalculation = calculateAnnualReview("95", [item({ id: "benefit", value: "100" })]);

    assert.equal(result.netRecurringEstimate, "5");
    assert.equal("recommendation" in result, false);
    assert.equal("decision" in result, false);
  });

  it("rejects duplicate, negative, and unlabeled values", () => {
    assert.throws(
      () => calculateAnnualReview("95", [item({ id: "same" }), item({ id: "same" })]),
      /Duplicate annual-review item id/,
    );
    assert.throws(() => calculateAnnualReview("-1", []), /Annual fee cannot be negative/);
    assert.throws(
      () => calculateAnnualReview("95", [item({ id: "negative", value: "-0.01" })]),
      /negative value/,
    );
    assert.throws(
      () => calculateAnnualReview("95", [item({ id: "missing", label: " " })]),
      /missing a label/,
    );
  });
});
