import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  resolveReminderOccurrence,
  resolveReminderOccurrences,
  type ReminderDefinition,
} from "../../src/domain/reminders/schedule.ts";

function reminder(overrides: Partial<ReminderDefinition> & Pick<ReminderDefinition, "id">): ReminderDefinition {
  return {
    targetType: "benefit_period",
    targetId: "benefit-period-1",
    reason: "benefit_expiration",
    title: "Use monthly credit",
    dueOn: "2026-08-31",
    leadDays: 14,
    enabled: true,
    snoozedUntil: null,
    dismissedOccurrenceDueOn: null,
    ...overrides,
  };
}

describe("reminder occurrence scheduling", () => {
  it("becomes visible on the configured lead date", () => {
    const before = resolveReminderOccurrence(reminder({ id: "credit" }), "2026-08-16");
    const starts = resolveReminderOccurrence(reminder({ id: "credit" }), "2026-08-17");

    assert.equal(before.state, "upcoming");
    assert.equal(starts.state, "due");
    assert.equal(starts.reminderStartsOn, "2026-08-17");
    assert.equal(starts.visibleOnUseSoon, true);
  });

  it("distinguishes overdue from due today", () => {
    assert.equal(resolveReminderOccurrence(reminder({ id: "credit" }), "2026-08-31").state, "due");
    assert.equal(resolveReminderOccurrence(reminder({ id: "credit" }), "2026-09-01").state, "overdue");
  });

  it("resurfaces on the snooze-until date", () => {
    const definition = reminder({ id: "credit", snoozedUntil: "2026-08-25" });

    assert.equal(resolveReminderOccurrence(definition, "2026-08-24").state, "snoozed");
    assert.equal(resolveReminderOccurrence(definition, "2026-08-25").state, "due");
  });

  it("dismisses only the matching occurrence, not a future reset", () => {
    const dismissed = reminder({ id: "credit", dismissedOccurrenceDueOn: "2026-08-31" });
    const nextPeriod = { ...dismissed, dueOn: "2026-09-30" };

    assert.equal(resolveReminderOccurrence(dismissed, "2026-08-20").state, "dismissed");
    assert.equal(resolveReminderOccurrence(nextPeriod, "2026-09-20").state, "due");
  });

  it("asks for a deadline rather than inventing one", () => {
    const occurrence = resolveReminderOccurrence(reminder({ id: "offer", dueOn: null }), "2026-08-02");

    assert.equal(occurrence.state, "needs_date");
    assert.equal(occurrence.daysUntilDue, null);
    assert.equal(occurrence.occurrenceKey, null);
  });

  it("keeps disabled reminders out of Use Soon", () => {
    const occurrence = resolveReminderOccurrence(reminder({ id: "off", enabled: false }), "2026-08-20");

    assert.equal(occurrence.state, "disabled");
    assert.equal(occurrence.visibleOnUseSoon, false);
  });

  it("sorts active attention ahead of future, snoozed, dismissed, and disabled items", () => {
    const occurrences = resolveReminderOccurrences(
      [
        reminder({ id: "disabled", enabled: false }),
        reminder({ id: "dismissed", dismissedOccurrenceDueOn: "2026-08-31" }),
        reminder({ id: "snoozed", snoozedUntil: "2026-09-01" }),
        reminder({ id: "future", dueOn: "2026-12-31" }),
        reminder({ id: "missing", dueOn: null }),
        reminder({ id: "due" }),
        reminder({ id: "overdue", dueOn: "2026-08-01" }),
      ],
      "2026-08-20",
    );

    assert.deepEqual(
      occurrences.map(({ id }) => id),
      ["overdue", "due", "missing", "future", "snoozed", "dismissed", "disabled"],
    );
  });

  it("handles leap days and rejects unsafe lead times", () => {
    const leap = resolveReminderOccurrence(reminder({ id: "leap", dueOn: "2028-03-01", leadDays: 1 }), "2028-02-29");
    assert.equal(leap.reminderStartsOn, "2028-02-29");
    assert.throws(
      () => resolveReminderOccurrence(reminder({ id: "bad", leadDays: -1 }), "2026-08-02"),
      /invalid lead time/,
    );
  });
});
