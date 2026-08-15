import { addDays, comparePlainDates, differenceInDays, parsePlainDate, type PlainDate } from "../shared/plain-date.ts";

export type ReminderReason =
  | "benefit_expiration"
  | "enrollment"
  | "welcome_offer_deadline"
  | "annual_review"
  | "connection_attention"
  | "catalog_verification"
  | "user_created";

export interface ReminderDefinition {
  id: string;
  targetType: "benefit_period" | "enrollment" | "welcome_offer" | "user_card" | "connection" | "catalog_item";
  targetId: string;
  reason: ReminderReason;
  title: string;
  dueOn: PlainDate | null;
  leadDays: number;
  enabled: boolean;
  snoozedUntil: PlainDate | null;
  dismissedOccurrenceDueOn: PlainDate | null;
}

export type ReminderOccurrenceState =
  | "needs_date"
  | "disabled"
  | "upcoming"
  | "due"
  | "overdue"
  | "snoozed"
  | "dismissed";

export interface ReminderOccurrence extends ReminderDefinition {
  occurrenceKey: string | null;
  reminderStartsOn: PlainDate | null;
  daysUntilDue: number | null;
  state: ReminderOccurrenceState;
  visibleOnUseSoon: boolean;
}

function validateDefinition(definition: ReminderDefinition): void {
  if (!definition.id.trim() || !definition.targetId.trim()) throw new Error("Reminder requires stable ids");
  if (!definition.title.trim()) throw new Error(`Reminder ${definition.id} is missing a title`);
  if (!Number.isInteger(definition.leadDays) || definition.leadDays < 0 || definition.leadDays > 3660) {
    throw new Error(`Reminder ${definition.id} has an invalid lead time`);
  }
  if (definition.dueOn !== null) parsePlainDate(definition.dueOn);
  if (definition.snoozedUntil !== null) parsePlainDate(definition.snoozedUntil);
  if (definition.dismissedOccurrenceDueOn !== null) parsePlainDate(definition.dismissedOccurrenceDueOn);
}

export function resolveReminderOccurrence(definition: ReminderDefinition, asOf: PlainDate): ReminderOccurrence {
  validateDefinition(definition);
  parsePlainDate(asOf);

  if (definition.dueOn === null) {
    return {
      ...definition,
      occurrenceKey: null,
      reminderStartsOn: null,
      daysUntilDue: null,
      state: definition.enabled ? "needs_date" : "disabled",
      visibleOnUseSoon: false,
    };
  }

  const occurrenceKey = `${definition.id}:${definition.dueOn}`;
  const reminderStartsOn = addDays(definition.dueOn, -definition.leadDays);
  const daysUntilDue = differenceInDays(definition.dueOn, asOf);

  let state: ReminderOccurrenceState;
  if (!definition.enabled) state = "disabled";
  else if (definition.dismissedOccurrenceDueOn === definition.dueOn) state = "dismissed";
  else if (definition.snoozedUntil !== null && comparePlainDates(asOf, definition.snoozedUntil) < 0) state = "snoozed";
  else if (daysUntilDue < 0) state = "overdue";
  else if (comparePlainDates(asOf, reminderStartsOn) >= 0) state = "due";
  else state = "upcoming";

  return {
    ...definition,
    occurrenceKey,
    reminderStartsOn,
    daysUntilDue,
    state,
    visibleOnUseSoon: state === "due" || state === "overdue",
  };
}

export function resolveReminderOccurrences(
  definitions: readonly ReminderDefinition[],
  asOf: PlainDate,
): ReminderOccurrence[] {
  const ids = new Set<string>();
  const occurrences = definitions.map((definition) => {
    if (ids.has(definition.id)) throw new Error(`Duplicate reminder id: ${definition.id}`);
    ids.add(definition.id);
    return resolveReminderOccurrence(definition, asOf);
  });

  const priority: Record<ReminderOccurrenceState, number> = {
    overdue: 1,
    due: 2,
    needs_date: 3,
    upcoming: 4,
    snoozed: 5,
    dismissed: 6,
    disabled: 7,
  };

  return occurrences.sort((a, b) => {
    const byState = priority[a.state] - priority[b.state];
    if (byState !== 0) return byState;
    if (a.daysUntilDue !== null && b.daysUntilDue !== null && a.daysUntilDue !== b.daysUntilDue) {
      return a.daysUntilDue - b.daysUntilDue;
    }
    const byTitle = a.title.localeCompare(b.title);
    return byTitle === 0 ? a.id.localeCompare(b.id) : byTitle;
  });
}
