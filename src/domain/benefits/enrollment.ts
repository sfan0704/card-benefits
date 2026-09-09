import { comparePlainDates, parsePlainDate, type PlainDate } from "../shared/plain-date.ts";

export interface BenefitEnrollmentTerms {
  benefitId: string;
  enrollmentRequired: boolean;
  selectionRequired: boolean;
  allowedOptionIds: readonly string[];
}

export type BenefitEnrollmentEventType =
  | "set_not_enrolled"
  | "set_enrolled"
  | "select_option"
  | "option_not_listed"
  | "mark_unknown";

export interface BenefitEnrollmentEvent {
  id: string;
  benefitId: string;
  eventType: BenefitEnrollmentEventType;
  selectedOptionId?: string;
  occurredOn: PlainDate;
  recordedAt: string;
  sourceType: "user_reported";
  confidence: "confirmed";
}

export type BenefitEnrollmentState =
  | "not_required"
  | "unknown"
  | "not_enrolled"
  | "selection_required"
  | "enrolled"
  | "option_not_listed";

export interface DerivedBenefitEnrollment {
  state: BenefitEnrollmentState;
  selectedOptionId: string | null;
  lastReportedOn: PlainDate | null;
}

interface EventMetadata {
  id: string;
  occurredOn: PlainDate;
  recordedAt: string;
}

function validateTerms(terms: BenefitEnrollmentTerms): void {
  if (!terms.benefitId.trim()) throw new Error("Enrollment terms require a benefit id");
  if (!terms.enrollmentRequired && terms.selectionRequired) {
    throw new Error("A benefit cannot require selection without enrollment");
  }
  if (!terms.selectionRequired && terms.allowedOptionIds.length > 0) {
    throw new Error("Enrollment options require a selection-based benefit");
  }
  const normalizedOptions = terms.allowedOptionIds.map((option) => option.trim());
  if (normalizedOptions.some((option) => !option)) throw new Error("Enrollment option ids cannot be blank");
  if (new Set(normalizedOptions).size !== normalizedOptions.length) throw new Error("Enrollment option ids must be unique");
}

function validateEvent(terms: BenefitEnrollmentTerms, event: BenefitEnrollmentEvent): void {
  if (!event.id.trim()) throw new Error("Enrollment event requires an id");
  if (event.benefitId !== terms.benefitId) throw new Error(`Enrollment event ${event.id} belongs to another benefit`);
  parsePlainDate(event.occurredOn);
  if (Number.isNaN(Date.parse(event.recordedAt))) throw new Error(`Enrollment event ${event.id} has an invalid timestamp`);

  if (event.eventType === "select_option") {
    if (!terms.selectionRequired) throw new Error("This benefit does not have an enrollment selection");
    if (!event.selectedOptionId || !terms.allowedOptionIds.includes(event.selectedOptionId)) {
      throw new Error(`Enrollment event ${event.id} selects an unknown option`);
    }
  } else if (event.selectedOptionId !== undefined) {
    throw new Error(`Enrollment event ${event.id} cannot include an option`);
  }
  if (event.eventType === "option_not_listed" && !terms.selectionRequired) {
    throw new Error("Option-not-listed applies only to selection-based enrollment");
  }
}

export function deriveBenefitEnrollment(
  terms: BenefitEnrollmentTerms,
  events: readonly BenefitEnrollmentEvent[],
  asOf: PlainDate,
): DerivedBenefitEnrollment {
  validateTerms(terms);
  parsePlainDate(asOf);

  const ids = new Set<string>();
  const ordered = [...events].sort((a, b) => {
    const byTime = a.recordedAt.localeCompare(b.recordedAt);
    return byTime === 0 ? a.id.localeCompare(b.id) : byTime;
  });
  for (const event of ordered) {
    if (ids.has(event.id)) throw new Error(`Duplicate enrollment event id: ${event.id}`);
    ids.add(event.id);
    validateEvent(terms, event);
  }

  if (!terms.enrollmentRequired) {
    if (events.length > 0) throw new Error("A benefit without enrollment cannot have enrollment events");
    return { state: "not_required", selectedOptionId: null, lastReportedOn: null };
  }

  let state: BenefitEnrollmentState = "unknown";
  let selectedOptionId: string | null = null;
  let lastReportedOn: PlainDate | null = null;
  for (const event of ordered) {
    if (comparePlainDates(event.occurredOn, asOf) > 0) continue;
    selectedOptionId = null;
    lastReportedOn = event.occurredOn;
    switch (event.eventType) {
      case "set_not_enrolled":
        state = "not_enrolled";
        break;
      case "set_enrolled":
        state = terms.selectionRequired ? "selection_required" : "enrolled";
        break;
      case "select_option":
        state = "enrolled";
        selectedOptionId = event.selectedOptionId ?? null;
        break;
      case "option_not_listed":
        state = "option_not_listed";
        break;
      case "mark_unknown":
        state = "unknown";
        break;
    }
  }

  return { state, selectedOptionId, lastReportedOn };
}

export function createBenefitEnrollmentEvent(
  terms: BenefitEnrollmentTerms,
  eventType: BenefitEnrollmentEventType,
  metadata: EventMetadata,
  selectedOptionId?: string,
): BenefitEnrollmentEvent {
  validateTerms(terms);
  const event: BenefitEnrollmentEvent = {
    ...metadata,
    benefitId: terms.benefitId,
    eventType,
    ...(selectedOptionId === undefined ? {} : { selectedOptionId }),
    sourceType: "user_reported",
    confidence: "confirmed",
  };
  validateEvent(terms, event);
  return event;
}
