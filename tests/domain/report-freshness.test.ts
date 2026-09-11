import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isUsageReportStale, usageReportFreshnessDays } from "../../src/domain/benefits/report-freshness.ts";

describe("usage report freshness", () => {
  it("scales its normal window to the benefit period", () => {
    assert.equal(usageReportFreshnessDays("2026-09-01", "2026-10-01"), 7);
    assert.equal(usageReportFreshnessDays("2026-07-01", "2026-10-01"), 21);
    assert.equal(usageReportFreshnessDays("2026-01-01", "2027-01-01"), 30);
    assert.equal(usageReportFreshnessDays("2026-01-01", null), 30);
  });

  it("flags an old report without changing its value", () => {
    assert.equal(isUsageReportStale({ startsOn: "2026-09-01", endsOn: "2026-10-01", lastReportedOn: "2026-09-02", usageState: "unused" }, "2026-09-10"), true);
    assert.equal(isUsageReportStale({ startsOn: "2026-09-01", endsOn: "2026-10-01", lastReportedOn: "2026-09-03", usageState: "partial" }, "2026-09-10"), false);
  });

  it("asks once more in the final week when the report predates it", () => {
    assert.equal(isUsageReportStale({ startsOn: "2026-01-01", endsOn: "2027-01-01", lastReportedOn: "2026-12-20", usageState: "partial" }, "2026-12-26"), true);
    assert.equal(isUsageReportStale({ startsOn: "2026-01-01", endsOn: "2027-01-01", lastReportedOn: "2026-12-25", usageState: "partial" }, "2026-12-26"), false);
  });

  it("never calls unknown rollover state or a fully-used period stale", () => {
    assert.equal(isUsageReportStale({ startsOn: "2026-09-01", endsOn: "2026-10-01", lastReportedOn: null, usageState: "unknown" }, "2026-09-29"), false);
    assert.equal(isUsageReportStale({ startsOn: "2026-01-01", endsOn: "2027-01-01", lastReportedOn: "2026-01-02", usageState: "used" }, "2026-12-30"), false);
  });
});
