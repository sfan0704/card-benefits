import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  configureCurrentUserReminder,
  listCurrentUserReminders,
  normalizeReminderConfiguration,
  normalizeReminderState,
  ReminderError,
  retryCurrentUserInAppReminder,
  setCurrentUserReminderState,
} from "../../src/server/reminders/reminder-adapter.ts";

const REMINDER_ID = "a1111111-1111-4111-8111-111111111111";
const CARD_ID = "b2222222-2222-4222-8222-222222222222";

function fakeClient(
  handler: (name: string, args: Record<string, unknown> | undefined) => Promise<{ data: unknown; error: unknown }>,
): SupabaseClient {
  return {
    schema(schemaName: string) {
      assert.equal(schemaName, "app");
      return { rpc: (name: string, args?: Record<string, unknown>) => handler(name, args) };
    },
  } as unknown as SupabaseClient;
}

const validRow = {
  reminder_id: REMINDER_ID,
  target_type: "benefit_period",
  reason: "benefit_expiration",
  title: "Use streaming credit before it resets",
  action_path: `/cards/${CARD_ID}`,
  timezone: "America/New_York",
  local_today: "2026-08-22",
  due_on: "2026-08-31",
  lead_days: "7",
  enabled: true,
  snoozed_until: null,
  dismissed_occurrence_due_on: null,
  occurrence_state: "upcoming",
  delivery_status: "not_due",
  delivery_attempt_count: "0",
  latest_failure_code: null,
};

describe("owner-scoped reminder adapter", () => {
  it("normalizes only bounded lead days and unambiguous states", () => {
    assert.deepEqual(normalizeReminderConfiguration({ leadDays: "030", enabled: true }), {
      leadDays: 30,
      enabled: true,
    });
    assert.deepEqual(normalizeReminderState({ state: "snooze", snoozedUntil: "2026-08-24" }), {
      state: "snooze",
      snoozedUntil: "2026-08-24",
    });
    assert.deepEqual(normalizeReminderState({ state: "dismiss", snoozedUntil: "" }), {
      state: "dismiss",
      snoozedUntil: null,
    });
    for (const input of [
      { leadDays: "366", enabled: true },
      { leadDays: "-1", enabled: true },
      { leadDays: "1.5", enabled: true },
      { leadDays: "7", enabled: "true" },
    ]) {
      assert.throws(() => normalizeReminderConfiguration(input), ReminderError);
    }
    for (const input of [
      { state: "snooze", snoozedUntil: "2026-02-31" },
      { state: "dismiss", snoozedUntil: "2026-08-24" },
      { state: "delete", snoozedUntil: null },
    ]) {
      assert.throws(() => normalizeReminderState(input), ReminderError);
    }
  });

  it("delivers eligible in-app occurrences before listing strict owner rows", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = [];
    const client = fakeClient(async (name, args) => {
      calls.push({ name, args });
      if (name === "deliver_current_user_in_app_reminders") return { data: "2", error: null };
      return { data: [validRow], error: null };
    });
    assert.deepEqual(await listCurrentUserReminders(client), [{
      reminderId: REMINDER_ID,
      targetType: "benefit_period",
      reason: "benefit_expiration",
      title: "Use streaming credit before it resets",
      actionPath: `/cards/${CARD_ID}`,
      timezone: "America/New_York",
      localToday: "2026-08-22",
      dueOn: "2026-08-31",
      leadDays: 7,
      enabled: true,
      snoozedUntil: null,
      dismissedOccurrenceDueOn: null,
      occurrenceState: "upcoming",
      deliveryStatus: "not_due",
      deliveryAttemptCount: 0,
      latestFailureCode: null,
    }]);
    assert.deepEqual(calls, [
      { name: "deliver_current_user_in_app_reminders", args: undefined },
      { name: "list_current_user_reminders", args: undefined },
    ]);
  });

  it("uses narrow owner-derived RPC arguments for config, state, and retry", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = [];
    const client = fakeClient(async (name, args) => {
      calls.push({ name, args });
      return { data: "1", error: null };
    });
    assert.equal(await configureCurrentUserReminder(client, REMINDER_ID, { leadDays: "30", enabled: false }), 1);
    assert.equal(await setCurrentUserReminderState(client, REMINDER_ID, { state: "snooze", snoozedUntil: "2026-08-24" }), 1);
    assert.equal(await retryCurrentUserInAppReminder(client, REMINDER_ID), 1);
    assert.deepEqual(calls, [
      {
        name: "configure_current_user_reminder",
        args: { input_reminder_id: REMINDER_ID, input_lead_days: 30, input_enabled: false },
      },
      {
        name: "set_current_user_reminder_state",
        args: { input_reminder_id: REMINDER_ID, input_state: "snooze", input_snoozed_until: "2026-08-24" },
      },
      { name: "retry_current_user_in_app_reminder", args: { input_reminder_id: REMINDER_ID } },
    ]);
    for (const call of calls) {
      for (const prohibited of ["owner", "email", "phone", "transaction", "merchant", "purchase", "balance", "card_number", "access_token"]) {
        assert.equal(Object.keys(call.args ?? {}).some((key) => key.includes(prohibited)), false);
      }
    }
  });

  it("fails closed for malformed rows, ids, delivery results, and updates", async () => {
    for (const row of [
      { ...validRow, action_path: "/settings" },
      { ...validRow, timezone: "Not/A_Timezone" },
      { ...validRow, delivery_status: "failed", latest_failure_code: null },
      { ...validRow, occurrence_state: "muted", enabled: true },
      { ...validRow, delivery_attempt_count: -1 },
    ]) {
      const client = fakeClient(async (name) => name.startsWith("deliver_")
        ? { data: 0, error: null }
        : { data: [row], error: null });
      await assert.rejects(listCurrentUserReminders(client), (error: unknown) => error instanceof ReminderError && error.code === "LIST_FAILED");
    }
    const badDelivery = fakeClient(async () => ({ data: -1, error: null }));
    await assert.rejects(listCurrentUserReminders(badDelivery), ReminderError);
    await assert.rejects(retryCurrentUserInAppReminder(badDelivery, "bad-id"), ReminderError);
    const badUpdate = fakeClient(async () => ({ data: 2, error: null }));
    await assert.rejects(retryCurrentUserInAppReminder(badUpdate, REMINDER_ID), ReminderError);
  });
});
