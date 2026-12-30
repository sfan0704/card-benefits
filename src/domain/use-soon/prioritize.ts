import { compareDecimals, isNonNegativeDecimal, normalizeDecimal, type DecimalString } from "../shared/decimal.ts";
import { differenceInDays, parsePlainDate, type PlainDate } from "../shared/plain-date.ts";

export type UseSoonReason =
  | "privacy_or_safety"
  | "connection_attention"
  | "enrollment_required"
  | "benefit_expiring"
  | "welcome_offer_deadline"
  | "annual_review"
  | "catalog_verification"
  | "user_reminder";

export interface UseSoonAction {
  id: string;
  reason: UseSoonReason;
  title: string;
  cardName: string;
  benefitName?: string;
  dueOn: PlainDate | null;
  estimatedValue: DecimalString | null;
  asOf?: PlainDate;
}

export type UseSoonUrgency = "overdue" | "today" | "soon" | "later" | "undated";

export interface RankedUseSoonAction extends UseSoonAction {
  daysRemaining: number | null;
  urgency: UseSoonUrgency;
}

const REASON_PRIORITY: Record<UseSoonReason, number> = {
  privacy_or_safety: 1,
  connection_attention: 1,
  enrollment_required: 2,
  benefit_expiring: 3,
  welcome_offer_deadline: 4,
  annual_review: 5,
  catalog_verification: 6,
  user_reminder: 7,
};

function urgencyFor(daysRemaining: number | null): UseSoonUrgency {
  if (daysRemaining === null) return "undated";
  if (daysRemaining < 0) return "overdue";
  if (daysRemaining === 0) return "today";
  if (daysRemaining <= 30) return "soon";
  return "later";
}

function compareNullableDates(a: PlainDate | null, b: PlainDate | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b);
}

function compareNullableValuesDescending(a: DecimalString | null, b: DecimalString | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return -compareDecimals(a, b);
}

export function rankUseSoonActions(actions: readonly UseSoonAction[], asOf: PlainDate): RankedUseSoonAction[] {
  parsePlainDate(asOf);
  const ids = new Set<string>();

  const ranked = actions.map((action): RankedUseSoonAction => {
    if (ids.has(action.id)) throw new Error(`Duplicate Use Soon action id: ${action.id}`);
    ids.add(action.id);
    if (!action.title.trim() || !action.cardName.trim()) throw new Error(`Use Soon action ${action.id} is missing a label`);
    if (action.dueOn !== null) parsePlainDate(action.dueOn);
    if (action.estimatedValue !== null && !isNonNegativeDecimal(action.estimatedValue)) {
      throw new Error(`Use Soon action ${action.id} has a negative estimated value`);
    }

    const dueOn = action.dueOn;
    const estimatedValue = action.estimatedValue === null ? null : normalizeDecimal(action.estimatedValue);
    const actionDate = action.asOf ?? asOf;
    if (action.asOf !== undefined) parsePlainDate(actionDate);
    const daysRemaining = dueOn === null ? null : differenceInDays(dueOn, actionDate);
    return { ...action, dueOn, estimatedValue, daysRemaining, urgency: urgencyFor(daysRemaining) };
  });

  return ranked.sort((a, b) => {
    const byReason = REASON_PRIORITY[a.reason] - REASON_PRIORITY[b.reason];
    if (byReason !== 0) return byReason;

    const byDueDate = compareNullableDates(a.dueOn, b.dueOn);
    if (byDueDate !== 0) return byDueDate;

    const byValue = compareNullableValuesDescending(a.estimatedValue, b.estimatedValue);
    if (byValue !== 0) return byValue;

    const byCard = a.cardName.localeCompare(b.cardName);
    if (byCard !== 0) return byCard;
    const byBenefit = (a.benefitName ?? "").localeCompare(b.benefitName ?? "");
    if (byBenefit !== 0) return byBenefit;
    return a.id.localeCompare(b.id);
  });
}
