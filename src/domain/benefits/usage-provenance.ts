import { compareDecimals, normalizeDecimal, type DecimalString } from "../shared/decimal.ts";
import { parsePlainDate, type PlainDate } from "../shared/plain-date.ts";

export type UsageProvenance = "issuer_reported" | "user_reported" | "transaction_inferred";
export type UsageConfidence = "confirmed" | "high" | "medium" | "low" | "unknown";

export interface UsageObservation {
  provenance: UsageProvenance;
  reportedTotal: DecimalString;
  observedOn: PlainDate;
  recordedAt: string;
  confidence: UsageConfidence;
}

export interface ResolvedUsageObservation {
  effective: UsageObservation | null;
  conflicting: readonly UsageObservation[];
  requiresAcknowledgement: boolean;
}

const precedence: Record<UsageProvenance, number> = {
  issuer_reported: 0,
  user_reported: 1,
  transaction_inferred: 2,
};

function validate(observation: UsageObservation): void {
  normalizeDecimal(observation.reportedTotal);
  parsePlainDate(observation.observedOn);
  if (Number.isNaN(new Date(observation.recordedAt).valueOf())) throw new Error("Invalid observation timestamp");
}

export function resolveUsageObservations(observations: readonly UsageObservation[]): ResolvedUsageObservation {
  observations.forEach(validate);
  const latestBySource = new Map<UsageProvenance, UsageObservation>();
  for (const observation of observations) {
    const current = latestBySource.get(observation.provenance);
    if (current === undefined || observation.recordedAt > current.recordedAt) latestBySource.set(observation.provenance, observation);
  }
  const ranked = [...latestBySource.values()].sort((a, b) => precedence[a.provenance] - precedence[b.provenance]);
  const effective = ranked[0] ?? null;
  if (effective === null) return { effective: null, conflicting: [], requiresAcknowledgement: false };
  const conflicting = ranked.slice(1).filter(({ reportedTotal }) => compareDecimals(reportedTotal, effective.reportedTotal) !== 0);
  return {
    effective,
    conflicting,
    requiresAcknowledgement: effective.provenance === "issuer_reported"
      && conflicting.some(({ provenance }) => provenance === "user_reported"),
  };
}
