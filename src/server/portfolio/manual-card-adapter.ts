import type { SupabaseClient } from "@supabase/supabase-js";

export type ManualCardLifecycleStatus = "active" | "downgraded" | "closed";
export type ManualCardIdentificationSource = "manual" | "provider_assisted";

export interface ManualCardSummary {
  id: string;
  issuerName: string;
  productName: string;
  nickname: string | null;
  openedOn: string | null;
  anniversaryMonth: number | null;
  anniversaryDay: number | null;
  lifecycleTimezone: string;
  nextReviewOn: string | null;
  lifecycleStatus: ManualCardLifecycleStatus;
  identificationSource: ManualCardIdentificationSource;
  createdAt: string;
}

export interface ManualCardInput {
  issuerName: string;
  productName: string;
  nickname: string | null;
  openedOn: string | null;
}

export interface CardDateInput {
  openedOn: string | null;
  anniversaryMonth: number;
  anniversaryDay: number;
  lifecycleTimezone: string;
}

export type ManualCardErrorCode =
  | "INVALID_INPUT"
  | "LIST_FAILED"
  | "DETAIL_FAILED"
  | "ADD_FAILED";

export class ManualCardError extends Error {
  readonly code: ManualCardErrorCode;

  constructor(code: ManualCardErrorCode) {
    super(code);
    this.name = "ManualCardError";
    this.code = code;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAIN_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const LIFECYCLE_STATUSES = new Set<ManualCardLifecycleStatus>(["active", "downgraded", "closed"]);
const IDENTIFICATION_SOURCES = new Set<ManualCardIdentificationSource>(["manual", "provider_assisted"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidPlainDate(value: string): boolean {
  const match = PLAIN_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
  );
}

function normalizeRequiredLabel(value: unknown, maximumLength: number): string {
  if (typeof value !== "string") throw new ManualCardError("INVALID_INPUT");
  if (CONTROL_CHARACTER_PATTERN.test(value)) throw new ManualCardError("INVALID_INPUT");
  const normalized = value.trim();
  if (
    normalized.length === 0
    || normalized.length > maximumLength
  ) {
    throw new ManualCardError("INVALID_INPUT");
  }
  return normalized;
}

function normalizeOptionalLabel(value: unknown, maximumLength: number): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") throw new ManualCardError("INVALID_INPUT");
  if (CONTROL_CHARACTER_PATTERN.test(value)) throw new ManualCardError("INVALID_INPUT");
  const normalized = value.trim();
  if (normalized.length === 0) return null;
  if (normalized.length > maximumLength) {
    throw new ManualCardError("INVALID_INPUT");
  }
  return normalized;
}

export function normalizeManualCardInput(input: Readonly<Record<string, unknown>>): ManualCardInput {
  const openedOn = normalizeOptionalLabel(input.openedOn, 10);
  if (openedOn !== null) {
    if (!isValidPlainDate(openedOn) || openedOn > new Date().toISOString().slice(0, 10)) {
      throw new ManualCardError("INVALID_INPUT");
    }
  }

  return {
    issuerName: normalizeRequiredLabel(input.issuerName, 100),
    productName: normalizeRequiredLabel(input.productName, 160),
    nickname: normalizeOptionalLabel(input.nickname, 80),
    openedOn,
  };
}

function validTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

function normalizeInteger(value: unknown): number {
  if (typeof value !== "string" || !/^\d{1,2}$/.test(value)) throw new ManualCardError("INVALID_INPUT");
  return Number(value);
}

export function normalizeCardDateInput(input: Readonly<Record<string, unknown>>): CardDateInput {
  const openedOn = normalizeOptionalLabel(input.openedOn, 10);
  if (openedOn !== null && (!isValidPlainDate(openedOn) || openedOn > new Date().toISOString().slice(0, 10))) {
    throw new ManualCardError("INVALID_INPUT");
  }
  if (typeof input.lifecycleTimezone !== "string" || input.lifecycleTimezone.length > 64 || !validTimezone(input.lifecycleTimezone)) {
    throw new ManualCardError("INVALID_INPUT");
  }

  let anniversaryMonth: number;
  let anniversaryDay: number;
  if (input.anniversaryMode === "opening_date") {
    if (openedOn === null) throw new ManualCardError("INVALID_INPUT");
    anniversaryMonth = Number(openedOn.slice(5, 7));
    anniversaryDay = Number(openedOn.slice(8, 10));
  } else if (input.anniversaryMode === "custom") {
    anniversaryMonth = normalizeInteger(input.anniversaryMonth);
    anniversaryDay = normalizeInteger(input.anniversaryDay);
  } else {
    throw new ManualCardError("INVALID_INPUT");
  }

  const maximumDay = anniversaryMonth === 2 ? 29 : [4, 6, 9, 11].includes(anniversaryMonth) ? 30 : 31;
  if (anniversaryMonth < 1 || anniversaryMonth > 12 || anniversaryDay < 1 || anniversaryDay > maximumDay) {
    throw new ManualCardError("INVALID_INPUT");
  }

  return {
    openedOn,
    anniversaryMonth,
    anniversaryDay,
    lifecycleTimezone: input.lifecycleTimezone,
  };
}

function parseManualCard(value: unknown): ManualCardSummary {
  if (
    !isRecord(value)
    || typeof value.id !== "string"
    || !UUID_PATTERN.test(value.id)
    || typeof value.issuer_name !== "string"
    || value.issuer_name.trim().length === 0
    || typeof value.product_name !== "string"
    || value.product_name.trim().length === 0
    || !(value.nickname === null || typeof value.nickname === "string")
    || !(value.opened_on === null || (typeof value.opened_on === "string" && isValidPlainDate(value.opened_on)))
    || !(value.anniversary_month === null || (typeof value.anniversary_month === "number" && Number.isInteger(value.anniversary_month)))
    || !(value.anniversary_day === null || (typeof value.anniversary_day === "number" && Number.isInteger(value.anniversary_day)))
    || ((value.anniversary_month === null) !== (value.anniversary_day === null))
    || typeof value.lifecycle_timezone !== "string"
    || !validTimezone(value.lifecycle_timezone)
    || !(value.next_review_on === null || (typeof value.next_review_on === "string" && isValidPlainDate(value.next_review_on)))
    || ((value.opened_on === null || value.anniversary_month === null) !== (value.next_review_on === null))
    || typeof value.lifecycle_status !== "string"
    || !LIFECYCLE_STATUSES.has(value.lifecycle_status as ManualCardLifecycleStatus)
    || typeof value.identification_source !== "string"
    || !IDENTIFICATION_SOURCES.has(value.identification_source as ManualCardIdentificationSource)
    || typeof value.created_at !== "string"
    || Number.isNaN(Date.parse(value.created_at))
  ) {
    throw new ManualCardError("LIST_FAILED");
  }

  return {
    id: value.id,
    issuerName: value.issuer_name,
    productName: value.product_name,
    nickname: value.nickname,
    openedOn: value.opened_on,
    anniversaryMonth: value.anniversary_month,
    anniversaryDay: value.anniversary_day,
    lifecycleTimezone: value.lifecycle_timezone,
    nextReviewOn: value.next_review_on,
    lifecycleStatus: value.lifecycle_status as ManualCardLifecycleStatus,
    identificationSource: value.identification_source as ManualCardIdentificationSource,
    createdAt: value.created_at,
  };
}

export async function listCurrentUserCards(client: SupabaseClient): Promise<readonly ManualCardSummary[]> {
  const { data, error } = await client.schema("app").rpc("list_current_user_cards");
  if (error || !Array.isArray(data)) throw new ManualCardError("LIST_FAILED");
  return data.map(parseManualCard);
}

export async function getCurrentUserCard(
  client: SupabaseClient,
  cardId: string,
): Promise<ManualCardSummary | null> {
  if (!UUID_PATTERN.test(cardId)) return null;
  const { data, error } = await client.schema("app").rpc("get_current_user_card", {
    input_card_id: cardId,
  });
  if (error || !Array.isArray(data)) throw new ManualCardError("DETAIL_FAILED");
  if (data.length === 0) return null;
  if (data.length !== 1) throw new ManualCardError("DETAIL_FAILED");
  try {
    return parseManualCard(data[0]);
  } catch {
    throw new ManualCardError("DETAIL_FAILED");
  }
}

export async function addCurrentUserManualCard(
  client: SupabaseClient,
  rawInput: Readonly<Record<string, unknown>>,
): Promise<string> {
  const input = normalizeManualCardInput(rawInput);
  const { data, error } = await client.schema("app").rpc("add_manual_card", {
    input_issuer_name: input.issuerName,
    input_product_name: input.productName,
    input_nickname: input.nickname,
    input_opened_on: input.openedOn,
  });
  if (error || typeof data !== "string" || !UUID_PATTERN.test(data)) {
    throw new ManualCardError("ADD_FAILED");
  }
  return data;
}

export async function correctCurrentUserCardDates(
  client: SupabaseClient,
  cardId: string,
  rawInput: Readonly<Record<string, unknown>>,
): Promise<number> {
  if (!UUID_PATTERN.test(cardId)) throw new ManualCardError("INVALID_INPUT");
  const input = normalizeCardDateInput(rawInput);
  const { data, error } = await client.schema("app").rpc("correct_current_user_card_dates", {
    input_card_id: cardId,
    input_opened_on: input.openedOn,
    input_anniversary_month: input.anniversaryMonth,
    input_anniversary_day: input.anniversaryDay,
    input_timezone: input.lifecycleTimezone,
  });
  const count = typeof data === "string" && /^\d+$/.test(data) ? Number(data) : data;
  if (error || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0 || count > 1) {
    throw new ManualCardError("DETAIL_FAILED");
  }
  return count;
}
