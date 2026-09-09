import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pageSource = readFileSync("src/app/(product)/reminders/page.tsx", "utf8");
const actionSource = readFileSync("src/server/reminders/actions.ts", "utf8");
const adapterSource = readFileSync("src/server/reminders/reminder-adapter.ts", "utf8");

describe("reminder UI boundary", () => {
  it("collects only bounded reminder controls and never payment or messaging data", () => {
    for (const requiredInput of ["reminderId", "leadDays", "enabled", "reminderState", "snoozedUntil"]) {
      assert.match(pageSource + actionSource, new RegExp(`\\b${requiredInput}\\b`));
    }
    const combined = `${pageSource}\n${actionSource}\n${adapterSource}`.toLowerCase();
    for (const prohibitedInput of [
      'name="owner', 'name="email', 'name="phone', 'name="transaction', 'name="merchant',
      'name="purchase', 'name="balance', 'name="cardnumber', 'name="lastfour', 'name="access_token',
    ]) {
      assert.equal(combined.includes(prohibitedInput), false, `Found prohibited input ${prohibitedInput}`);
    }
  });

  it("uses owner-scoped hosted RPCs while local sample data stays preview-only", () => {
    assert.match(pageSource, /process\.env\.APP_ENV === "local"/);
    assert.match(pageSource, /listCurrentUserReminders/);
    assert.match(adapterSource, /deliver_current_user_in_app_reminders/);
    assert.match(adapterSource, /list_current_user_reminders/);
    assert.doesNotMatch(adapterSource, /input_owner/);
  });

  it("renders empty, unavailable, delivery, retry, and external-channel boundary states", () => {
    for (const requiredCopy of [
      "Nothing is scheduled right now.",
      "Reminders are temporarily unavailable.",
      "Delivered privately in this app.",
      "In-app rendering was unavailable.",
      "Retry in-app delivery",
      "Email, SMS, and push are not enabled",
      "Open card action",
    ]) {
      assert.equal(pageSource.includes(requiredCopy), true, `Missing reminder state copy: ${requiredCopy}`);
    }
  });
});
