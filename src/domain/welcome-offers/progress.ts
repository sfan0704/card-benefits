import {
  addDecimals,
  compareDecimals,
  negateDecimal,
  normalizeDecimal,
  subtractDecimals,
  type DecimalString,
} from "../shared/decimal.ts";
import { comparePlainDates, differenceInDays, parsePlainDate, type PlainDate } from "../shared/plain-date.ts";

export interface WelcomeOfferTerms {
  id: string;
  startsOn: PlainDate;
  deadline: PlainDate | null;
  spendTarget: DecimalString;
  rewardAmount: DecimalString;
  rewardUnit: string;
}

export type WelcomeOfferProgressEventType =
  | "set_total"
  | "reverse"
  | "mark_unknown"
  | "mark_completed"
  | "reopen"
  | "cancel";

export interface WelcomeOfferProgressEvent {
  id: string;
  welcomeOfferId: string;
  eventType: WelcomeOfferProgressEventType;
  progressDelta?: DecimalString;
  reportedTotal?: DecimalString;
  reversesEventId?: string;
  occurredOn: PlainDate;
  recordedAt: string;
  sourceType: "user_reported";
  confidence: "confirmed";
}

export type WelcomeOfferProgressState =
  | "not_started"
  | "unknown"
  | "tracking"
  | "target_reached"
  | "completed"
  | "expired"
  | "cancelled";

export interface DerivedWelcomeOfferProgress {
  state: WelcomeOfferProgressState;
  knowledge: "unknown" | "known";
  reportedProgress: DecimalString | null;
  remaining: DecimalString | null;
  targetReached: boolean | null;
  completionReported: boolean;
  cancelled: boolean;
  daysRemaining: number | null;
}

interface ReplayResult extends DerivedWelcomeOfferProgress {
  ledgerTotal: DecimalString;
  eventsById: Map<string, WelcomeOfferProgressEvent>;
  reversedEventIds: Set<string>;
}

interface EventMetadata {
  id: string;
  occurredOn: PlainDate;
  recordedAt: string;
}

const NUMERIC_EVENT_TYPES = new Set<WelcomeOfferProgressEventType>(["set_total", "reverse"]);

function assertTerms(terms: WelcomeOfferTerms): void {
  if (!terms.id.trim()) throw new Error("Welcome offer requires a stable id");
  parsePlainDate(terms.startsOn);
  if (terms.deadline !== null) {
    parsePlainDate(terms.deadline);
    if (comparePlainDates(terms.deadline, terms.startsOn) < 0) {
      throw new Error("Welcome-offer deadline cannot precede its start date");
    }
  }
  if (compareDecimals(terms.spendTarget, "0") <= 0) throw new Error("Welcome-offer spend target must be positive");
  if (compareDecimals(terms.rewardAmount, "0") <= 0) throw new Error("Welcome-offer reward amount must be positive");
  if (!terms.rewardUnit.trim()) throw new Error("Welcome offer requires a reward unit");
}

function assertEvent(terms: WelcomeOfferTerms, event: WelcomeOfferProgressEvent): void {
  if (event.welcomeOfferId !== terms.id) throw new Error(`Event ${event.id} belongs to another welcome offer`);
  parsePlainDate(event.occurredOn);
  if (comparePlainDates(event.occurredOn, terms.startsOn) < 0) {
    throw new Error(`Event ${event.id} occurs before the welcome offer starts`);
  }
  if (Number.isNaN(Date.parse(event.recordedAt))) throw new Error(`Event ${event.id} has an invalid recorded timestamp`);
}

function sortedEvents(events: readonly WelcomeOfferProgressEvent[]): WelcomeOfferProgressEvent[] {
  return [...events].sort((a, b) => {
    const byTime = a.recordedAt.localeCompare(b.recordedAt);
    return byTime === 0 ? a.id.localeCompare(b.id) : byTime;
  });
}

function replayWelcomeOffer(
  terms: WelcomeOfferTerms,
  events: readonly WelcomeOfferProgressEvent[],
  asOf: PlainDate,
): ReplayResult {
  assertTerms(terms);
  parsePlainDate(asOf);

  const orderedEvents = sortedEvents(events);
  const allEventIds = new Set<string>();
  for (const event of orderedEvents) {
    if (allEventIds.has(event.id)) throw new Error(`Duplicate welcome-offer event id: ${event.id}`);
    allEventIds.add(event.id);
    assertEvent(terms, event);
  }

  let total: DecimalString = "0";
  let knowledge: "unknown" | "known" = "unknown";
  let completionReported = false;
  let cancelled = false;
  const eventsById = new Map<string, WelcomeOfferProgressEvent>();
  const reversedEventIds = new Set<string>();

  for (const event of orderedEvents) {
    if (comparePlainDates(event.occurredOn, asOf) > 0) continue;

    if (NUMERIC_EVENT_TYPES.has(event.eventType)) {
      if (event.progressDelta === undefined) throw new Error(`Numeric event ${event.id} requires progressDelta`);
      const delta = normalizeDecimal(event.progressDelta);

      if (event.eventType === "reverse") {
        if (!event.reversesEventId) throw new Error(`Reverse event ${event.id} requires a target`);
        const target = eventsById.get(event.reversesEventId);
        if (!target || target.eventType !== "set_total") throw new Error(`Reverse event ${event.id} has an invalid target`);
        if (reversedEventIds.has(target.id)) throw new Error(`Event ${target.id} has already been reversed`);
        if (target.progressDelta === undefined || compareDecimals(delta, negateDecimal(target.progressDelta)) !== 0) {
          throw new Error(`Reverse event ${event.id} does not offset its target`);
        }
        reversedEventIds.add(target.id);
      }

      total = addDecimals(total, delta);
      if (compareDecimals(total, "0") < 0) throw new Error(`Event ${event.id} moves progress below zero`);
      if (event.eventType === "set_total") {
        if (event.reportedTotal === undefined || compareDecimals(total, event.reportedTotal) !== 0) {
          throw new Error(`Set-total event ${event.id} does not match its reported total`);
        }
      }
      knowledge = "known";
    } else {
      if (event.progressDelta !== undefined || event.reportedTotal !== undefined) {
        throw new Error(`State event ${event.id} cannot contain an amount`);
      }
      switch (event.eventType) {
        case "mark_unknown":
          knowledge = "unknown";
          break;
        case "mark_completed":
          completionReported = true;
          cancelled = false;
          break;
        case "reopen":
          completionReported = false;
          cancelled = false;
          break;
        case "cancel":
          cancelled = true;
          completionReported = false;
          break;
      }
    }
    eventsById.set(event.id, event);
  }

  const daysRemaining = terms.deadline === null ? null : differenceInDays(terms.deadline, asOf);
  const targetReached = knowledge === "known" ? compareDecimals(total, terms.spendTarget) >= 0 : null;
  const reportedProgress = knowledge === "known" ? total : null;
  const remaining =
    knowledge === "unknown"
      ? null
      : targetReached
        ? "0"
        : subtractDecimals(normalizeDecimal(terms.spendTarget), total);

  let state: WelcomeOfferProgressState;
  if (comparePlainDates(asOf, terms.startsOn) < 0) state = "not_started";
  else if (cancelled) state = "cancelled";
  else if (completionReported) state = "completed";
  else if (daysRemaining !== null && daysRemaining < 0) state = "expired";
  else if (knowledge === "unknown") state = "unknown";
  else if (targetReached) state = "target_reached";
  else state = "tracking";

  return {
    state,
    knowledge,
    reportedProgress,
    remaining,
    targetReached,
    completionReported,
    cancelled,
    daysRemaining,
    ledgerTotal: total,
    eventsById,
    reversedEventIds,
  };
}

export function deriveWelcomeOfferProgress(
  terms: WelcomeOfferTerms,
  events: readonly WelcomeOfferProgressEvent[],
  asOf: PlainDate,
): DerivedWelcomeOfferProgress {
  const { ledgerTotal: _total, eventsById: _events, reversedEventIds: _reversed, ...derived } = replayWelcomeOffer(
    terms,
    events,
    asOf,
  );
  return derived;
}

export function createWelcomeOfferSetTotalEvent(
  terms: WelcomeOfferTerms,
  existingEvents: readonly WelcomeOfferProgressEvent[],
  targetTotal: DecimalString,
  metadata: EventMetadata,
): WelcomeOfferProgressEvent {
  const replay = replayWelcomeOffer(terms, existingEvents, metadata.occurredOn);
  const normalizedTarget = normalizeDecimal(targetTotal);
  if (compareDecimals(normalizedTarget, "0") < 0) throw new Error("Reported welcome-offer progress cannot be negative");

  return {
    ...metadata,
    welcomeOfferId: terms.id,
    eventType: "set_total",
    progressDelta: subtractDecimals(normalizedTarget, replay.ledgerTotal),
    reportedTotal: normalizedTarget,
    sourceType: "user_reported",
    confidence: "confirmed",
  };
}

export function createWelcomeOfferReversalEvent(
  terms: WelcomeOfferTerms,
  existingEvents: readonly WelcomeOfferProgressEvent[],
  targetEventId: string,
  metadata: EventMetadata,
): WelcomeOfferProgressEvent {
  const replay = replayWelcomeOffer(terms, existingEvents, metadata.occurredOn);
  const target = replay.eventsById.get(targetEventId);
  if (!target || target.eventType !== "set_total" || target.progressDelta === undefined) {
    throw new Error(`Cannot reverse welcome-offer event: ${targetEventId}`);
  }
  if (replay.reversedEventIds.has(targetEventId)) {
    throw new Error(`Welcome-offer event has already been reversed: ${targetEventId}`);
  }

  const event: WelcomeOfferProgressEvent = {
    ...metadata,
    welcomeOfferId: terms.id,
    eventType: "reverse",
    progressDelta: negateDecimal(target.progressDelta),
    reversesEventId: targetEventId,
    sourceType: "user_reported",
    confidence: "confirmed",
  };
  replayWelcomeOffer(terms, [...existingEvents, event], metadata.occurredOn);
  return event;
}

export function createWelcomeOfferStateEvent(
  terms: WelcomeOfferTerms,
  eventType: Extract<WelcomeOfferProgressEventType, "mark_unknown" | "mark_completed" | "reopen" | "cancel">,
  metadata: EventMetadata,
): WelcomeOfferProgressEvent {
  const event: WelcomeOfferProgressEvent = {
    ...metadata,
    welcomeOfferId: terms.id,
    eventType,
    sourceType: "user_reported",
    confidence: "confirmed",
  };
  assertTerms(terms);
  assertEvent(terms, event);
  return event;
}
