import { addDays, differenceInDays, parsePlainDate, type PlainDate } from "../shared/plain-date.ts";

export interface UsageReportFreshnessInput {
  startsOn: PlainDate;
  endsOn: PlainDate | null;
  lastReportedOn: PlainDate | null;
  usageState: "unknown" | "unused" | "partial" | "used" | "skipped" | "unavailable";
}

export function usageReportFreshnessDays(startsOn: PlainDate, endsOn: PlainDate | null): number {
  parsePlainDate(startsOn);
  if (endsOn === null) return 30;
  const periodDays = differenceInDays(endsOn, startsOn);
  if (periodDays <= 31) return 7;
  if (periodDays <= 92) return 21;
  return 30;
}

export function isUsageReportStale(input: UsageReportFreshnessInput, asOf: PlainDate): boolean {
  parsePlainDate(asOf);
  if (input.usageState === "used" || input.lastReportedOn === null) return false;
  parsePlainDate(input.lastReportedOn);

  const age = differenceInDays(asOf, input.lastReportedOn);
  if (age > usageReportFreshnessDays(input.startsOn, input.endsOn)) return true;

  if (input.endsOn !== null) {
    const lastEligibleDay = addDays(input.endsOn, -1);
    const finalWeekStarts = addDays(lastEligibleDay, -6);
    const daysRemaining = differenceInDays(lastEligibleDay, asOf);
    return daysRemaining >= 0 && daysRemaining <= 6 && input.lastReportedOn < finalWeekStarts;
  }
  return false;
}
