import type { SupabaseClient } from "@supabase/supabase-js";

import { parsePlainDate, type PlainDate } from "../../domain/shared/plain-date.ts";

export interface UsageReportMetadata {
  periodId: string;
  lastReportedOn: PlainDate;
  lastReportedAt: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseRow(value: unknown): UsageReportMetadata {
  if (!isRecord(value)
    || typeof value.period_id !== "string"
    || !UUID_PATTERN.test(value.period_id)
    || typeof value.last_reported_on !== "string"
    || typeof value.last_reported_at !== "string") throw new Error("LIST_FAILED");
  parsePlainDate(value.last_reported_on);
  const timestamp = new Date(value.last_reported_at);
  if (Number.isNaN(timestamp.valueOf()) || !/^\d{4}-\d{2}-\d{2}T/.test(value.last_reported_at)) throw new Error("LIST_FAILED");
  return {
    periodId: value.period_id,
    lastReportedOn: value.last_reported_on,
    lastReportedAt: value.last_reported_at,
  };
}

export async function listCurrentUserBenefitUsageReports(client: SupabaseClient): Promise<ReadonlyMap<string, UsageReportMetadata>> {
  const { data, error } = await client.schema("app").rpc("list_current_user_benefit_usage_reports");
  if (error || !Array.isArray(data)) throw new Error("LIST_FAILED");
  const reports = data.map(parseRow);
  const byPeriod = new Map(reports.map((report) => [report.periodId, report]));
  if (byPeriod.size !== reports.length) throw new Error("LIST_FAILED");
  return byPeriod;
}
