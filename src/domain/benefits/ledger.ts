import {
  addDecimals,
  compareDecimals,
  negateDecimal,
  normalizeDecimal,
  subtractDecimals,
  type DecimalString,
} from "../shared/decimal.ts";
import { comparePlainDates, parsePlainDate, type PlainDate } from "../shared/plain-date.ts";

export type BenefitUsageState = "unknown" | "unused" | "partial" | "used" | "skipped" | "unavailable" | "ended";

export type BenefitUsageEventType =
  | "consume"
  | "set_total"
  | "reverse"
  | "correct"
  | "mark_unknown"
  | "skip"
  | "unskip"
  | "mark_unavailable"
  | "restore";

export interface BenefitLedgerPeriod {
  id: string;
  startsOn: PlainDate;
  endsOn: PlainDate | null;
  allowance: DecimalString;
  unit: "currency" | "points" | "uses";
  currency?: string;
}

export interface BenefitUsageEvent {
  id: string;
  periodId: string;
  eventType: BenefitUsageEventType;
  consumedDelta?: DecimalString;
  reportedTotal?: DecimalString;
  reversesEventId?: string;
  occurredOn: PlainDate;
  recordedAt: string;
  sourceType: "user_reported";
  confidence: "confirmed";
}

export interface DerivedBenefitUsage {
  state: BenefitUsageState;
  knowledge: "unknown" | "known";
  used: DecimalString | null;
  remaining: DecimalString | null;
  skipped: boolean;
  unavailable: boolean;
}

interface ReplayResult extends DerivedBenefitUsage {
  ledgerTotal: DecimalString;
  eventsById: Map<string, BenefitUsageEvent>;
  reversedEventIds: Set<string>;
}

const NUMERIC_EVENT_TYPES = new Set<BenefitUsageEventType>(["consume", "set_total", "reverse", "correct"]);

function assertPeriod(period: BenefitLedgerPeriod): void {
  parsePlainDate(period.startsOn);
  if (period.endsOn !== null) {
    parsePlainDate(period.endsOn);
    if (comparePlainDates(period.startsOn, period.endsOn) >= 0) {
      throw new Error("Benefit period must end after it starts");
    }
  }
  if (compareDecimals(period.allowance, "0") <= 0) {
    throw new Error("Benefit allowance must be greater than zero");
  }
  if (period.unit === "currency" && !period.currency) {
    throw new Error("Currency benefits require a currency code");
  }
}

function assertEventDate(period: BenefitLedgerPeriod, event: BenefitUsageEvent): void {
  parsePlainDate(event.occurredOn);
  if (comparePlainDates(event.occurredOn, period.startsOn) < 0) {
    throw new Error(`Event ${event.id} occurs before the benefit period`);
  }
  if (period.endsOn !== null && comparePlainDates(event.occurredOn, period.endsOn) >= 0) {
    throw new Error(`Event ${event.id} occurs after the benefit period`);
  }
  if (Number.isNaN(Date.parse(event.recordedAt))) {
    throw new Error(`Event ${event.id} has an invalid recorded timestamp`);
  }
}

function sortedEvents(events: readonly BenefitUsageEvent[]): BenefitUsageEvent[] {
  return [...events].sort((a, b) => {
    const byTime = a.recordedAt.localeCompare(b.recordedAt);
    return byTime === 0 ? a.id.localeCompare(b.id) : byTime;
  });
}

function replayBenefitUsage(
  period: BenefitLedgerPeriod,
  events: readonly BenefitUsageEvent[],
  asOf: PlainDate,
): ReplayResult {
  assertPeriod(period);
  parsePlainDate(asOf);

  let total: DecimalString = "0";
  let knowledge: "unknown" | "known" = "unknown";
  let skipped = false;
  let unavailable = false;
  const eventsById = new Map<string, BenefitUsageEvent>();
  const reversedEventIds = new Set<string>();

  const orderedEvents = sortedEvents(events);
  const allEventIds = new Set<string>();
  for (const event of orderedEvents) {
    if (event.periodId !== period.id) {
      throw new Error(`Event ${event.id} belongs to another benefit period`);
    }
    if (allEventIds.has(event.id)) {
      throw new Error(`Duplicate benefit event id: ${event.id}`);
    }
    allEventIds.add(event.id);
    assertEventDate(period, event);
  }

  for (const event of orderedEvents) {
    if (comparePlainDates(event.occurredOn, asOf) > 0) continue;

    if (NUMERIC_EVENT_TYPES.has(event.eventType)) {
      if (event.consumedDelta === undefined) {
        throw new Error(`Numeric event ${event.id} requires consumedDelta`);
      }
      const delta = normalizeDecimal(event.consumedDelta);

      if (event.eventType === "consume" && compareDecimals(delta, "0") <= 0) {
        throw new Error(`Consume event ${event.id} must be positive`);
      }

      if (event.eventType === "reverse") {
        if (!event.reversesEventId) throw new Error(`Reverse event ${event.id} requires a target`);
        const target = eventsById.get(event.reversesEventId);
        if (!target || !NUMERIC_EVENT_TYPES.has(target.eventType) || target.eventType === "reverse") {
          throw new Error(`Reverse event ${event.id} has an invalid target`);
        }
        if (reversedEventIds.has(target.id)) {
          throw new Error(`Event ${target.id} has already been reversed`);
        }
        if (target.consumedDelta === undefined || compareDecimals(delta, negateDecimal(target.consumedDelta)) !== 0) {
          throw new Error(`Reverse event ${event.id} does not offset its target`);
        }
        reversedEventIds.add(target.id);
      }

      total = addDecimals(total, delta);
      if (compareDecimals(total, "0") < 0 || compareDecimals(total, period.allowance) > 0) {
        throw new Error(`Event ${event.id} moves usage outside the period allowance`);
      }
      if (event.eventType === "set_total") {
        if (event.reportedTotal === undefined || compareDecimals(total, event.reportedTotal) !== 0) {
          throw new Error(`Set-total event ${event.id} does not match its reported total`);
        }
      }
      knowledge = "known";
    } else {
      if (event.consumedDelta !== undefined || event.reportedTotal !== undefined) {
        throw new Error(`State event ${event.id} cannot contain an amount`);
      }
      switch (event.eventType) {
        case "mark_unknown":
          knowledge = "unknown";
          break;
        case "skip":
          skipped = true;
          break;
        case "unskip":
          skipped = false;
          break;
        case "mark_unavailable":
          unavailable = true;
          break;
        case "restore":
          unavailable = false;
          break;
      }
    }

    eventsById.set(event.id, event);
  }

  const ended = period.endsOn !== null && comparePlainDates(asOf, period.endsOn) >= 0;
  const used = knowledge === "known" ? total : null;
  const remaining = knowledge === "known" ? subtractDecimals(period.allowance, total) : null;

  let state: BenefitUsageState;
  if (ended) state = "ended";
  else if (unavailable) state = "unavailable";
  else if (skipped) state = "skipped";
  else if (knowledge === "unknown") state = "unknown";
  else if (compareDecimals(total, "0") === 0) state = "unused";
  else if (compareDecimals(total, period.allowance) < 0) state = "partial";
  else state = "used";

  return { state, knowledge, used, remaining, skipped, unavailable, ledgerTotal: total, eventsById, reversedEventIds };
}

export function deriveBenefitUsage(
  period: BenefitLedgerPeriod,
  events: readonly BenefitUsageEvent[],
  asOf: PlainDate,
): DerivedBenefitUsage {
  const { ledgerTotal: _ledgerTotal, eventsById: _eventsById, reversedEventIds: _reversed, ...derived } =
    replayBenefitUsage(period, events, asOf);
  return derived;
}

interface EventMetadata {
  id: string;
  occurredOn: PlainDate;
  recordedAt: string;
}

export function createSetTotalEvent(
  period: BenefitLedgerPeriod,
  existingEvents: readonly BenefitUsageEvent[],
  targetTotal: DecimalString,
  metadata: EventMetadata,
): BenefitUsageEvent {
  const replay = replayBenefitUsage(period, existingEvents, metadata.occurredOn);
  const normalizedTarget = normalizeDecimal(targetTotal);
  if (compareDecimals(normalizedTarget, "0") < 0 || compareDecimals(normalizedTarget, period.allowance) > 0) {
    throw new Error("Reported total must be within the benefit allowance");
  }

  return {
    ...metadata,
    periodId: period.id,
    eventType: "set_total",
    consumedDelta: subtractDecimals(normalizedTarget, replay.ledgerTotal),
    reportedTotal: normalizedTarget,
    sourceType: "user_reported",
    confidence: "confirmed",
  };
}

export function createAddUsageEvent(
  period: BenefitLedgerPeriod,
  existingEvents: readonly BenefitUsageEvent[],
  amount: DecimalString,
  metadata: EventMetadata,
): BenefitUsageEvent {
  const normalizedAmount = normalizeDecimal(amount);
  if (compareDecimals(normalizedAmount, "0") <= 0) {
    throw new Error("Added usage must be greater than zero");
  }
  const event: BenefitUsageEvent = {
    ...metadata,
    periodId: period.id,
    eventType: "consume",
    consumedDelta: normalizedAmount,
    sourceType: "user_reported",
    confidence: "confirmed",
  };
  replayBenefitUsage(period, [...existingEvents, event], metadata.occurredOn);
  return event;
}

export function createReversalEvent(
  period: BenefitLedgerPeriod,
  existingEvents: readonly BenefitUsageEvent[],
  targetEventId: string,
  metadata: EventMetadata,
): BenefitUsageEvent {
  const replay = replayBenefitUsage(period, existingEvents, metadata.occurredOn);
  const target = replay.eventsById.get(targetEventId);
  if (!target || !NUMERIC_EVENT_TYPES.has(target.eventType) || target.eventType === "reverse") {
    throw new Error(`Cannot reverse event: ${targetEventId}`);
  }
  if (replay.reversedEventIds.has(targetEventId) || target.consumedDelta === undefined) {
    throw new Error(`Event has already been reversed: ${targetEventId}`);
  }

  const event: BenefitUsageEvent = {
    ...metadata,
    periodId: period.id,
    eventType: "reverse",
    consumedDelta: negateDecimal(target.consumedDelta),
    reversesEventId: target.id,
    sourceType: "user_reported",
    confidence: "confirmed",
  };
  replayBenefitUsage(period, [...existingEvents, event], metadata.occurredOn);
  return event;
}

export function createStateEvent(
  period: BenefitLedgerPeriod,
  eventType: Extract<BenefitUsageEventType, "mark_unknown" | "skip" | "unskip" | "mark_unavailable" | "restore">,
  metadata: EventMetadata,
): BenefitUsageEvent {
  const event: BenefitUsageEvent = {
    ...metadata,
    periodId: period.id,
    eventType,
    sourceType: "user_reported",
    confidence: "confirmed",
  };
  assertPeriod(period);
  assertEventDate(period, event);
  return event;
}
