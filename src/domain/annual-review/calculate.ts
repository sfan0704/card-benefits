import {
  addDecimals,
  compareDecimals,
  isNonNegativeDecimal,
  normalizeDecimal,
  subtractDecimals,
  type DecimalString,
} from "../shared/decimal.ts";

export type AnnualReviewValueKind = "recurring" | "first_year_only" | "one_time_current_year";
export type AnnualReviewInclusion = "included" | "excluded" | "unknown";

export interface AnnualReviewValueItem {
  id: string;
  label: string;
  kind: AnnualReviewValueKind;
  inclusion: AnnualReviewInclusion;
  value: DecimalString | null;
}

export interface AnnualReviewCalculation {
  annualFee: DecimalString;
  recurringIncludedValue: DecimalString;
  netRecurringEstimate: DecimalString;
  firstYearOnlyValue: DecimalString;
  oneTimeCurrentYearValue: DecimalString;
  unknownRecurringItemIds: string[];
  excludedItemIds: string[];
  completeness: "complete" | "has_unknowns";
}

export function calculateAnnualReview(
  annualFee: DecimalString,
  items: readonly AnnualReviewValueItem[],
): AnnualReviewCalculation {
  const normalizedFee = normalizeDecimal(annualFee);
  if (!isNonNegativeDecimal(normalizedFee)) throw new Error("Annual fee cannot be negative");

  let recurringIncludedValue: DecimalString = "0";
  let firstYearOnlyValue: DecimalString = "0";
  let oneTimeCurrentYearValue: DecimalString = "0";
  const unknownRecurringItemIds: string[] = [];
  const excludedItemIds: string[] = [];
  const ids = new Set<string>();

  for (const item of items) {
    if (ids.has(item.id)) throw new Error(`Duplicate annual-review item id: ${item.id}`);
    ids.add(item.id);
    if (!item.label.trim()) throw new Error(`Annual-review item ${item.id} is missing a label`);

    if (item.inclusion === "excluded") {
      excludedItemIds.push(item.id);
      continue;
    }
    if (item.inclusion === "unknown" || item.value === null) {
      if (item.kind === "recurring") unknownRecurringItemIds.push(item.id);
      continue;
    }

    const value = normalizeDecimal(item.value);
    if (compareDecimals(value, "0") < 0) throw new Error(`Annual-review item ${item.id} has a negative value`);

    switch (item.kind) {
      case "recurring":
        recurringIncludedValue = addDecimals(recurringIncludedValue, value);
        break;
      case "first_year_only":
        firstYearOnlyValue = addDecimals(firstYearOnlyValue, value);
        break;
      case "one_time_current_year":
        oneTimeCurrentYearValue = addDecimals(oneTimeCurrentYearValue, value);
        break;
    }
  }

  return {
    annualFee: normalizedFee,
    recurringIncludedValue,
    netRecurringEstimate: subtractDecimals(recurringIncludedValue, normalizedFee),
    firstYearOnlyValue,
    oneTimeCurrentYearValue,
    unknownRecurringItemIds,
    excludedItemIds,
    completeness: unknownRecurringItemIds.length > 0 ? "has_unknowns" : "complete",
  };
}
