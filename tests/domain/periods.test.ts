import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { nextFixedPeriod, resolveBenefitWindow } from "../../src/domain/benefits/periods.ts";
import { addDays, differenceInDays } from "../../src/domain/shared/plain-date.ts";

describe("benefit period resolution", () => {
  it("resolves a calendar month with an exclusive end", () => {
    assert.deepEqual(resolveBenefitWindow({ kind: "calendar_month", timezone: "America/New_York" }, "2026-08-02"), {
      kind: "calendar_month",
      periodKey: "calendar_month:2026-08-01",
      startsOn: "2026-08-01",
      endsOn: "2026-09-01",
      timezone: "America/New_York",
    });
  });

  it("resolves quarter, half-year, and calendar-year windows", () => {
    assert.deepEqual(resolveBenefitWindow({ kind: "calendar_quarter", timezone: "UTC" }, "2026-08-02"), {
      kind: "calendar_quarter",
      periodKey: "calendar_quarter:2026-07-01",
      startsOn: "2026-07-01",
      endsOn: "2026-10-01",
      timezone: "UTC",
    });
    assert.equal(
      resolveBenefitWindow({ kind: "calendar_half_year", timezone: "UTC" }, "2026-08-02").periodKey,
      "calendar_half_year:2026-07-01",
    );
    assert.deepEqual(
      resolveBenefitWindow({ kind: "calendar_year", timezone: "UTC", calendarStartMonth: 4 }, "2026-02-15"),
      {
        kind: "calendar_year",
        periodKey: "calendar_year:2025-04-01",
        startsOn: "2025-04-01",
        endsOn: "2026-04-01",
        timezone: "UTC",
      },
    );
  });

  it("uses the latest card anniversary on or before the requested date", () => {
    assert.deepEqual(
      resolveBenefitWindow(
        { kind: "cardmember_year", timezone: "America/New_York", anniversaryMonth: 10, anniversaryDay: 12 },
        "2026-08-02",
      ),
      {
        kind: "cardmember_year",
        periodKey: "cardmember_year:2025-10-12",
        startsOn: "2025-10-12",
        endsOn: "2026-10-12",
        timezone: "America/New_York",
      },
    );
  });

  it("clamps a leap-day anniversary in non-leap years", () => {
    const period = resolveBenefitWindow(
      { kind: "cardmember_year", timezone: "UTC", anniversaryMonth: 2, anniversaryDay: 29 },
      "2026-02-28",
    );
    assert.equal(period.startsOn, "2026-02-28");
    assert.equal("endsOn" in period ? period.endsOn : null, "2027-02-28");
  });

  it("preserves a statement-cycle day across short months", () => {
    const schedule = { kind: "statement_cycle" as const, timezone: "America/New_York", cycleDay: 31 };
    const februaryCycle = resolveBenefitWindow(schedule, "2026-03-01");
    assert.deepEqual(februaryCycle, {
      kind: "statement_cycle",
      periodKey: "statement_cycle:2026-02-28",
      startsOn: "2026-02-28",
      endsOn: "2026-03-31",
      timezone: "America/New_York",
    });

    if (februaryCycle.kind === "rolling_window") throw new Error("Expected a fixed period");
    const marchCycle = nextFixedPeriod(februaryCycle, schedule);
    assert.deepEqual(marchCycle, {
      kind: "statement_cycle",
      periodKey: "statement_cycle:2026-03-31",
      startsOn: "2026-03-31",
      endsOn: "2026-04-30",
      timezone: "America/New_York",
    });
    assert.equal(nextFixedPeriod(marchCycle, schedule).endsOn, "2026-05-31");
  });

  it("preserves a leap-day anniversary across successive periods", () => {
    const schedule = { kind: "cardmember_year" as const, timezone: "UTC", anniversaryMonth: 2, anniversaryDay: 29 };
    const period2027 = resolveBenefitWindow(schedule, "2027-02-28");
    if (period2027.kind === "rolling_window") throw new Error("Expected a fixed period");
    const period2028 = nextFixedPeriod(period2027, schedule);
    assert.equal(period2028.startsOn, "2028-02-29");
    assert.equal(period2028.endsOn, "2029-02-28");
  });

  it("keeps rolling eligibility unknown when the last use is unknown", () => {
    assert.deepEqual(resolveBenefitWindow({ kind: "rolling_window", timezone: "UTC", intervalMonths: 48 }, "2026-08-02"), {
      kind: "rolling_window",
      periodKey: "rolling_window:unknown:48m",
      lastUsedOn: null,
      nextEligibleOn: null,
      eligibleNow: null,
      timezone: "UTC",
    });
  });

  it("calculates rolling eligibility from a user-confirmed last-use date", () => {
    const schedule = { kind: "rolling_window" as const, timezone: "UTC", intervalMonths: 48, lastUsedOn: "2022-08-15" };
    assert.deepEqual(resolveBenefitWindow(schedule, "2026-08-02"), {
      kind: "rolling_window",
      periodKey: "rolling_window:2022-08-15:48m",
      lastUsedOn: "2022-08-15",
      nextEligibleOn: "2026-08-15",
      eligibleNow: false,
      timezone: "UTC",
    });
    assert.equal(resolveBenefitWindow(schedule, "2026-08-15").eligibleNow, true);
  });

  it("represents a one-time benefit without inventing an end date", () => {
    assert.deepEqual(resolveBenefitWindow({ kind: "one_time", timezone: "UTC", startsOn: "2025-11-18" }, "2026-08-02"), {
      kind: "one_time",
      periodKey: "one_time:2025-11-18",
      startsOn: "2025-11-18",
      endsOn: null,
      timezone: "UTC",
    });
  });

  it("rejects invalid schedules instead of guessing", () => {
    assert.throws(
      () => resolveBenefitWindow({ kind: "statement_cycle", timezone: "UTC", cycleDay: 0 }, "2026-08-02"),
      /Invalid statement-cycle day/,
    );
    assert.throws(
      () => resolveBenefitWindow({ kind: "calendar_month", timezone: "Not\/A_Timezone" }, "2026-08-02"),
      /Invalid IANA timezone/,
    );
    assert.throws(
      () =>
        resolveBenefitWindow(
          { kind: "rolling_window", timezone: "UTC", intervalMonths: 48, lastUsedOn: "2026-08-03" },
          "2026-08-02",
        ),
      /cannot be in the future/,
    );
  });

  it("uses exact Gregorian day math even for years JavaScript Date treats specially", () => {
    assert.equal(differenceInDays("0099-03-01", "0099-02-28"), 1);
    assert.equal(addDays("0099-12-31", 1), "0100-01-01");
    assert.equal(addDays("2000-02-28", 1), "2000-02-29");
    assert.equal(addDays("1900-02-28", 1), "1900-03-01");
  });
});
