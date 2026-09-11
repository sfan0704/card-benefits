import type { SupabaseClient } from "@supabase/supabase-js";

import { parsePlainDate, type PlainDate } from "../../domain/shared/plain-date.ts";
import type { UsageConfidence, UsageProvenance } from "../../domain/benefits/usage-provenance.ts";

export interface UsageReportMetadata {
  periodId: string;
  lastReportedOn: PlainDate;
  lastReportedAt: string;
  provenance: UsageProvenance;
  confidence: UsageConfidence;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROVENANCES = new Set<UsageProvenance>(["issuer_reported", "user_reported", "transaction_inferred"]);
const CONFIDENCES = new Set<UsageConfidence>(["confirmed", "high", "medium", "low", "unknown"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseRow(value: unknown): UsageReportMetadata {
  if (!isRecord(value)
    || typeof value.period_id !== "string"
    || !UUID_PATTERN.test(value.period_id)
    || typeof value.last_reported_on !== "string"
    || typeof value.last_reported_at !== "string"
    || typeof value.provenance !== "string"
    || !PROVENANCES.has(value.provenance as UsageProvenance)
    || typeof value.confidence !== "string"
    || !CONFIDENCES.has(value.confidence as UsageConfidence)) throw new Error("LIST_FAILED");
  parsePlainDate(value.last_reported_on);
  const timestamp = new Date(value.last_reported_at);
  if (Number.isNaN(timestamp.valueOf()) || !/^\d{4}-\d{2}-\d{2}T/.test(value.last_reported_at)) throw new Error("LIST_FAILED");
  return {
    periodId: value.period_id,
    lastReportedOn: value.last_reported_on,
    lastReportedAt: value.last_reported_at,
    provenance: value.provenance as UsageProvenance,
    confidence: value.confidence as UsageConfidence,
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
