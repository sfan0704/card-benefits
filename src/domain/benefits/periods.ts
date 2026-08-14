import {
  addMonths,
  clampedDate,
  comparePlainDates,
  fromMonthSerial,
  monthSerial,
  parsePlainDate,
  type PlainDate,
} from "../shared/plain-date.ts";

export type FixedPeriodKind =
  | "calendar_month"
  | "calendar_quarter"
  | "calendar_half_year"
  | "calendar_year"
  | "cardmember_year"
  | "statement_cycle"
  | "one_time";

export type PeriodSchedule =
  | { kind: "calendar_month"; timezone: string }
  | { kind: "calendar_quarter"; timezone: string; calendarStartMonth?: number }
  | { kind: "calendar_half_year"; timezone: string; calendarStartMonth?: number }
  | { kind: "calendar_year"; timezone: string; calendarStartMonth?: number }
  | { kind: "cardmember_year"; timezone: string; anniversaryMonth: number; anniversaryDay: number }
  | { kind: "statement_cycle"; timezone: string; cycleDay: number }
  | { kind: "rolling_window"; timezone: string; intervalMonths: number; lastUsedOn?: PlainDate }
  | { kind: "one_time"; timezone: string; startsOn: PlainDate };

type RollingPeriodSchedule = Extract<PeriodSchedule, { kind: "rolling_window" }>;
type FixedPeriodSchedule = Exclude<PeriodSchedule, RollingPeriodSchedule>;

export interface FixedBenefitPeriod {
  kind: FixedPeriodKind;
  periodKey: string;
  startsOn: PlainDate;
  endsOn: PlainDate | null;
  timezone: string;
}

export interface RollingBenefitWindow {
  kind: "rolling_window";
  periodKey: string;
  lastUsedOn: PlainDate | null;
  nextEligibleOn: PlainDate | null;
  eligibleNow: boolean | null;
  timezone: string;
}

export type ResolvedBenefitWindow = FixedBenefitPeriod | RollingBenefitWindow;

function assertTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
  } catch {
    throw new Error(`Invalid IANA timezone: ${timezone}`);
  }
}

function assertMonth(month: number): void {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Invalid month: ${month}`);
  }
}

function floorDiv(value: number, divisor: number): number {
  return Math.floor(value / divisor);
}

function calendarPeriod(
  kind: "calendar_month" | "calendar_quarter" | "calendar_half_year" | "calendar_year",
  asOf: PlainDate,
  timezone: string,
  intervalMonths: number,
  calendarStartMonth = 1,
): FixedBenefitPeriod {
  assertMonth(calendarStartMonth);
  const { year, month } = parsePlainDate(asOf);
  const currentSerial = monthSerial(year, month);
  const anchorSerial = calendarStartMonth - 1;
  const periodIndex = floorDiv(currentSerial - anchorSerial, intervalMonths);
  const startSerial = anchorSerial + periodIndex * intervalMonths;
  const startsOn = fromMonthSerial(startSerial);
  const endsOn = fromMonthSerial(startSerial + intervalMonths);

  return { kind, periodKey: `${kind}:${startsOn}`, startsOn, endsOn, timezone };
}

function cardmemberYear(
  asOf: PlainDate,
  timezone: string,
  anniversaryMonth: number,
  anniversaryDay: number,
): FixedBenefitPeriod {
  assertMonth(anniversaryMonth);
  if (!Number.isInteger(anniversaryDay) || anniversaryDay < 1 || anniversaryDay > 31) {
    throw new Error(`Invalid anniversary day: ${anniversaryDay}`);
  }

  const { year } = parsePlainDate(asOf);
  let startsOn = clampedDate(year, anniversaryMonth, anniversaryDay);
  if (comparePlainDates(startsOn, asOf) > 0) {
    startsOn = clampedDate(year - 1, anniversaryMonth, anniversaryDay);
  }
  const starts = parsePlainDate(startsOn);
  const endsOn = clampedDate(starts.year + 1, anniversaryMonth, anniversaryDay);

  return {
    kind: "cardmember_year",
    periodKey: `cardmember_year:${startsOn}`,
    startsOn,
    endsOn,
    timezone,
  };
}

function statementCycle(asOf: PlainDate, timezone: string, cycleDay: number): FixedBenefitPeriod {
  if (!Number.isInteger(cycleDay) || cycleDay < 1 || cycleDay > 31) {
    throw new Error(`Invalid statement-cycle day: ${cycleDay}`);
  }

  const { year, month } = parsePlainDate(asOf);
  const currentSerial = monthSerial(year, month);
  let startSerial = currentSerial;
  let startsOn = fromMonthSerial(startSerial, cycleDay);
  if (comparePlainDates(startsOn, asOf) > 0) {
    startSerial -= 1;
    startsOn = fromMonthSerial(startSerial, cycleDay);
  }
  const endsOn = fromMonthSerial(startSerial + 1, cycleDay);

  return {
    kind: "statement_cycle",
    periodKey: `statement_cycle:${startsOn}`,
    startsOn,
    endsOn,
    timezone,
  };
}

export function resolveBenefitWindow(schedule: RollingPeriodSchedule, asOf: PlainDate): RollingBenefitWindow;
export function resolveBenefitWindow(schedule: FixedPeriodSchedule, asOf: PlainDate): FixedBenefitPeriod;
export function resolveBenefitWindow(schedule: PeriodSchedule, asOf: PlainDate): ResolvedBenefitWindow;
export function resolveBenefitWindow(schedule: PeriodSchedule, asOf: PlainDate): ResolvedBenefitWindow {
  parsePlainDate(asOf);
  assertTimezone(schedule.timezone);

  switch (schedule.kind) {
    case "calendar_month":
      return calendarPeriod(schedule.kind, asOf, schedule.timezone, 1);
    case "calendar_quarter":
      return calendarPeriod(schedule.kind, asOf, schedule.timezone, 3, schedule.calendarStartMonth);
    case "calendar_half_year":
      return calendarPeriod(schedule.kind, asOf, schedule.timezone, 6, schedule.calendarStartMonth);
    case "calendar_year":
      return calendarPeriod(schedule.kind, asOf, schedule.timezone, 12, schedule.calendarStartMonth);
    case "cardmember_year":
      return cardmemberYear(asOf, schedule.timezone, schedule.anniversaryMonth, schedule.anniversaryDay);
    case "statement_cycle":
      return statementCycle(asOf, schedule.timezone, schedule.cycleDay);
    case "one_time": {
      parsePlainDate(schedule.startsOn);
      if (comparePlainDates(schedule.startsOn, asOf) > 0) {
        throw new Error("One-time benefit has not started yet");
      }
      return {
        kind: schedule.kind,
        periodKey: `one_time:${schedule.startsOn}`,
        startsOn: schedule.startsOn,
        endsOn: null,
        timezone: schedule.timezone,
      };
    }
    case "rolling_window": {
      if (!Number.isInteger(schedule.intervalMonths) || schedule.intervalMonths <= 0) {
        throw new Error(`Invalid rolling interval: ${schedule.intervalMonths}`);
      }
      if (schedule.lastUsedOn === undefined) {
        return {
          kind: schedule.kind,
          periodKey: `rolling_window:unknown:${schedule.intervalMonths}m`,
          lastUsedOn: null,
          nextEligibleOn: null,
          eligibleNow: null,
          timezone: schedule.timezone,
        };
      }
      parsePlainDate(schedule.lastUsedOn);
      if (comparePlainDates(schedule.lastUsedOn, asOf) > 0) {
        throw new Error("Rolling-window last-use date cannot be in the future");
      }
      const nextEligibleOn = addMonths(schedule.lastUsedOn, schedule.intervalMonths);
      return {
        kind: schedule.kind,
        periodKey: `rolling_window:${schedule.lastUsedOn}:${schedule.intervalMonths}m`,
        lastUsedOn: schedule.lastUsedOn,
        nextEligibleOn,
        eligibleNow: comparePlainDates(asOf, nextEligibleOn) >= 0,
        timezone: schedule.timezone,
      };
    }
  }
}

export function nextFixedPeriod(period: FixedBenefitPeriod, schedule?: PeriodSchedule): FixedBenefitPeriod {
  if (period.endsOn === null) {
    throw new Error("One-time periods do not have a next period");
  }

  if (schedule !== undefined) {
    if (schedule.kind === "rolling_window" || schedule.kind !== period.kind) {
      throw new Error("The period schedule does not match the fixed period");
    }
    const resolved = resolveBenefitWindow(schedule, period.endsOn);
    if (resolved.kind === "rolling_window") throw new Error("Expected a fixed period");
    return resolved;
  }

  if (period.kind === "cardmember_year" || period.kind === "statement_cycle") {
    throw new Error(`${period.kind} requires its original schedule to preserve the preferred anchor`);
  }

  const intervalMonths: Partial<Record<FixedPeriodKind, number>> = {
    calendar_month: 1,
    calendar_quarter: 3,
    calendar_half_year: 6,
    calendar_year: 12,
    cardmember_year: 12,
    statement_cycle: 1,
  };
  const months = intervalMonths[period.kind];
  if (months === undefined) throw new Error(`Unsupported period kind: ${period.kind}`);

  const startsOn = period.endsOn;
  const endsOn = addMonths(startsOn, months);
  return {
    ...period,
    periodKey: `${period.kind}:${startsOn}`,
    startsOn,
    endsOn,
  };
}
