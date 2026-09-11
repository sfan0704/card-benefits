import type { UsageProvenance } from "../domain/benefits/usage-provenance.ts";

const labels: Record<UsageProvenance, string> = {
  issuer_reported: "Issuer reported",
  user_reported: "You reported",
  transaction_inferred: "Estimated from activity",
};

export function UsageProvenancePill({ provenance }: { provenance: UsageProvenance }) {
  return <span className={`provenance-pill provenance-${provenance.replace("_", "-")}`}>{labels[provenance]}</span>;
}
