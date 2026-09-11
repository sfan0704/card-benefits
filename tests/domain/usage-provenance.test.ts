import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveUsageObservations, type UsageObservation } from "../../src/domain/benefits/usage-provenance.ts";

function observation(provenance: UsageObservation["provenance"], reportedTotal: string, recordedAt: string): UsageObservation {
  return { provenance, reportedTotal, recordedAt, observedOn: "2026-09-11", confidence: provenance === "transaction_inferred" ? "medium" : "confirmed" };
}

describe("usage provenance resolution", () => {
  it("uses issuer, then user, then inferred precedence independent of arrival order", () => {
    const result = resolveUsageObservations([
      observation("transaction_inferred", "8", "2026-09-11T15:00:00.000Z"),
      observation("issuer_reported", "10", "2026-09-11T13:00:00.000Z"),
      observation("user_reported", "9", "2026-09-11T14:00:00.000Z"),
    ]);
    assert.equal(result.effective?.provenance, "issuer_reported");
    assert.deepEqual(result.conflicting.map(({ provenance }) => provenance), ["user_reported", "transaction_inferred"]);
    assert.equal(result.requiresAcknowledgement, true);
  });

  it("keeps only the latest observation from each source and ignores equal-value agreement", () => {
    const result = resolveUsageObservations([
      observation("user_reported", "4", "2026-09-10T12:00:00.000Z"),
      observation("user_reported", "5", "2026-09-11T12:00:00.000Z"),
      observation("transaction_inferred", "5.00", "2026-09-11T13:00:00.000Z"),
    ]);
    assert.equal(result.effective?.reportedTotal, "5");
    assert.deepEqual(result.conflicting, []);
    assert.equal(result.requiresAcknowledgement, false);
  });

  it("returns an explicit empty resolution", () => {
    assert.deepEqual(resolveUsageObservations([]), { effective: null, conflicting: [], requiresAcknowledgement: false });
  });
});
