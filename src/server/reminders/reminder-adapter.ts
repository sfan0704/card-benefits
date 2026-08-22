import type { SupabaseClient } from "@supabase/supabase-js";

export type ReminderReason = "benefit_expiration" | "welcome_offer_deadline" | "annual_review";
export type ReminderOccurrenceState = "upcoming" | "due" | "overdue" | "snoozed" | "dismissed" | "muted";
export type ReminderDeliveryStatus = "not_due" | "pending" | "delivered" | "failed";

export interface ReminderSummary {
  reminderId: string;
  targetType: "benefit_period" | "welcome_offer" | "user_card";
  reason: ReminderReason;
  title: string;
  actionPath: string;
  timezone: string;
  localToday: string;
  dueOn: string;
  leadDays: number;
  enabled: boolean;
  snoozedUntil: string | null;
  dismissedOccurrenceDueOn: string | null;
  occurrenceState: ReminderOccurrenceState;
  deliveryStatus: ReminderDeliveryStatus;
  deliveryAttemptCount: number;
  latestFailureCode: "render_unavailable" | null;
}

export interface ReminderConfigurationInput {
  leadDays: number;
  enabled: boolean;
}

export interface ReminderStateInput {
  state: "enable" | "disable" | "snooze" | "dismiss";
  snoozedUntil: string | null;
}

export type ReminderErrorCode = "INVALID_INPUT" | "LIST_FAILED" | "UPDATE_FAILED";

export class ReminderError extends Error {
  readonly code: ReminderErrorCode;

  constructor(code: ReminderErrorCode) {
    super(code);
    this.name = "ReminderError";
    this.code = code;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAIN_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ACTION_PATTERN = /^\/cards\/([0-9a-f-]{36})$/i;
const TARGET_TYPES = new Set(["benefit_period", "welcome_offer", "user_card"]);
const REASONS = new Set<ReminderReason>(["benefit_expiration", "welcome_offer_deadline", "annual_review"]);
const OCCURRENCE_STATES = new Set<ReminderOccurrenceState>(["upcoming", "due", "overdue", "snoozed", "dismissed", "muted"]);
const DELIVERY_STATUSES = new Set<ReminderDeliveryStatus>(["not_due", "pending", "delivered", "failed"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = PLAIN_DATE_PATTERN.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1])
    && date.getUTCMonth() === Number(match[2]) - 1
    && date.getUTCDate() === Number(match[3]);
}

function validTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

function databaseCount(value: unknown): number | null {
  const parsed = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof parsed === "number" && Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function parseReminder(value: unknown): ReminderSummary {
  if (
    !isRecord(value)
    || typeof value.reminder_id !== "string"
    || !UUID_PATTERN.test(value.reminder_id)
    || typeof value.target_type !== "string"
    || !TARGET_TYPES.has(value.target_type)
    || typeof value.reason !== "string"
    || !REASONS.has(value.reason as ReminderReason)
    || typeof value.title !== "string"
    || value.title.trim().length === 0
    || value.title.length > 200
    || typeof value.action_path !== "string"
    || !ACTION_PATTERN.test(value.action_path)
    || !UUID_PATTERN.test(ACTION_PATTERN.exec(value.action_path)?.[1] ?? "")
    || typeof value.timezone !== "string"
    || !validTimezone(value.timezone)
    || !validDate(value.local_today)
    || !validDate(value.due_on)
    || typeof value.enabled !== "boolean"
    || !(value.snoozed_until === null || validDate(value.snoozed_until))
    || !(value.dismissed_occurrence_due_on === null || validDate(value.dismissed_occurrence_due_on))
    || typeof value.occurrence_state !== "string"
    || !OCCURRENCE_STATES.has(value.occurrence_state as ReminderOccurrenceState)
    || typeof value.delivery_status !== "string"
    || !DELIVERY_STATUSES.has(value.delivery_status as ReminderDeliveryStatus)
    || !(value.latest_failure_code === null || value.latest_failure_code === "render_unavailable")
  ) {
    throw new ReminderError("LIST_FAILED");
  }
  const leadDays = databaseCount(value.lead_days);
  const deliveryAttemptCount = databaseCount(value.delivery_attempt_count);
  if (
    leadDays === null
    || leadDays > 365
    || deliveryAttemptCount === null
    || (value.delivery_status === "failed" && value.latest_failure_code !== "render_unavailable")
    || (value.delivery_status !== "failed" && value.latest_failure_code !== null)
    || ((value.occurrence_state === "muted") !== !value.enabled)
  ) {
    throw new ReminderError("LIST_FAILED");
  }
  return {
    reminderId: value.reminder_id,
    targetType: value.target_type as ReminderSummary["targetType"],
    reason: value.reason as ReminderReason,
    title: value.title,
    actionPath: value.action_path,
    timezone: value.timezone,
    localToday: value.local_today,
    dueOn: value.due_on,
    leadDays,
    enabled: value.enabled,
    snoozedUntil: value.snoozed_until,
    dismissedOccurrenceDueOn: value.dismissed_occurrence_due_on,
    occurrenceState: value.occurrence_state as ReminderOccurrenceState,
    deliveryStatus: value.delivery_status as ReminderDeliveryStatus,
    deliveryAttemptCount,
    latestFailureCode: value.latest_failure_code,
  };
}

function normalizeInteger(value: unknown): number {
  if (typeof value !== "string" || !/^\d{1,3}$/.test(value)) throw new ReminderError("INVALID_INPUT");
  const parsed = Number(value);
  if (parsed > 365) throw new ReminderError("INVALID_INPUT");
  return parsed;
}

export function normalizeReminderConfiguration(input: Readonly<Record<string, unknown>>): ReminderConfigurationInput {
  if (typeof input.enabled !== "boolean") throw new ReminderError("INVALID_INPUT");
  return { leadDays: normalizeInteger(input.leadDays), enabled: input.enabled };
}

export function normalizeReminderState(input: Readonly<Record<string, unknown>>): ReminderStateInput {
  if (input.state !== "enable" && input.state !== "disable" && input.state !== "dismiss" && input.state !== "snooze") {
    throw new ReminderError("INVALID_INPUT");
  }
  if (input.state === "snooze") {
    if (!validDate(input.snoozedUntil)) throw new ReminderError("INVALID_INPUT");
    return { state: input.state, snoozedUntil: input.snoozedUntil };
  }
  if (!(input.snoozedUntil === null || input.snoozedUntil === undefined || input.snoozedUntil === "")) {
    throw new ReminderError("INVALID_INPUT");
  }
  return { state: input.state, snoozedUntil: null };
}

function requireId(reminderId: string): void {
  if (!UUID_PATTERN.test(reminderId)) throw new ReminderError("INVALID_INPUT");
}

function updatedCount(data: unknown, error: unknown): number {
  const count = databaseCount(data);
  if (error || count === null || count > 1) throw new ReminderError("UPDATE_FAILED");
  return count;
}

export async function listCurrentUserReminders(client: SupabaseClient): Promise<readonly ReminderSummary[]> {
  const delivery = await client.schema("app").rpc("deliver_current_user_in_app_reminders");
  if (delivery.error || databaseCount(delivery.data) === null) throw new ReminderError("LIST_FAILED");
  const { data, error } = await client.schema("app").rpc("list_current_user_reminders");
  if (error || !Array.isArray(data)) throw new ReminderError("LIST_FAILED");
  try {
    return data.map(parseReminder);
  } catch {
    throw new ReminderError("LIST_FAILED");
  }
}

export async function configureCurrentUserReminder(
  client: SupabaseClient,
  reminderId: string,
  rawInput: Readonly<Record<string, unknown>>,
): Promise<number> {
  requireId(reminderId);
  const input = normalizeReminderConfiguration(rawInput);
  const { data, error } = await client.schema("app").rpc("configure_current_user_reminder", {
    input_reminder_id: reminderId,
    input_lead_days: input.leadDays,
    input_enabled: input.enabled,
  });
  return updatedCount(data, error);
}

export async function setCurrentUserReminderState(
  client: SupabaseClient,
  reminderId: string,
  rawInput: Readonly<Record<string, unknown>>,
): Promise<number> {
  requireId(reminderId);
  const input = normalizeReminderState(rawInput);
  const { data, error } = await client.schema("app").rpc("set_current_user_reminder_state", {
    input_reminder_id: reminderId,
    input_state: input.state,
    input_snoozed_until: input.snoozedUntil,
  });
  return updatedCount(data, error);
}

export async function retryCurrentUserInAppReminder(client: SupabaseClient, reminderId: string): Promise<number> {
  requireId(reminderId);
  const { data, error } = await client.schema("app").rpc("retry_current_user_in_app_reminder", {
    input_reminder_id: reminderId,
  });
  return updatedCount(data, error);
}
