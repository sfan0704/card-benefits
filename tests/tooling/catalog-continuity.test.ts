import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { canonicalJson } from "../../src/catalog/repository.ts";
import { resolveBenefitWindow } from "../../src/domain/benefits/periods.ts";

interface BenefitTerms {
  allowanceMinor: number;
  currency: "USD";
  cadence: "calendar_quarter" | "calendar_year";
  timezone: string;
  enrollmentRequired: boolean;
  cap: "card" | "shared";
}

interface TermPayloads {
  product: { annualFeeMinor: number; currency: "USD" };
  benefit: BenefitTerms;
  earning: { productVersionId: string; category: string; multiplier: string };
}

type Term = {
  [Scope in keyof TermPayloads]: {
    scope: Scope;
    subject: string;
    cohort: string;
    versionId: string;
    terms: TermPayloads[Scope];
  };
}[keyof TermPayloads];

type Benefit = Extract<Term, { scope: "benefit" }>;

interface Source {
  id: string;
  fingerprint: string;
  originallyRetrievedOn: string;
}

interface Review {
  id: string;
  scope: Term["scope"];
  versionId: string;
  semanticDigest: string;
  assertions: readonly string[];
  sourceId: string;
  fingerprint: string;
  retrievedOn: string;
  approvedOn: string;
  recordedOn: string;
  nextVerificationOn: string;
  reviewer: string;
  outcome: "positive" | "disputed" | "unsupported";
}

function semanticDigest(term: Term): string {
  return createHash("sha256").update(canonicalJson([
    "synthetic-terms/v1", term.scope, term.subject, term.cohort, term.terms,
  ])).digest("hex");
}

function recordReview(reviews: readonly Review[], term: Term, source: Source, input: Review) {
  const candidate = { ...input, assertions: [...input.assertions].sort() };
  const replay = reviews.find((review) => review.id === candidate.id);
  if (replay) {
    assert.equal(canonicalJson(replay), canonicalJson(candidate), "review identity conflict");
    return reviews;
  }
  assert.equal(candidate.scope, term.scope);
  assert.equal(candidate.versionId, term.versionId);
  assert.equal(candidate.semanticDigest, semanticDigest(term), "semantic digest mismatch");
  assert.equal(candidate.sourceId, source.id);
  assert.equal(candidate.fingerprint, source.fingerprint, "source fingerprint mismatch");
  assert.ok(source.originallyRetrievedOn <= candidate.retrievedOn);
  assert.ok(candidate.retrievedOn <= candidate.approvedOn && candidate.approvedOn <= candidate.recordedOn);
  assert.ok(candidate.approvedOn < candidate.nextVerificationOn && candidate.reviewer.trim());
  assert.equal(new Set(candidate.assertions).size, candidate.assertions.length);
  assert.ok(candidate.assertions.every((field) => Object.hasOwn(term.terms, field)));
  assert.ok(!reviews.some((review) =>
    review.scope === candidate.scope && review.versionId === candidate.versionId &&
    review.recordedOn === candidate.recordedOn), "ambiguous review order");
  return [...reviews, candidate];
}

function evidence(term: Term, reviews: readonly Review[], recordedAsOf: string, on: string) {
  const review = reviews.filter((entry) => entry.scope === term.scope && entry.versionId === term.versionId &&
    entry.recordedOn <= recordedAsOf && entry.approvedOn <= on)
    .sort((left, right) => right.recordedOn.localeCompare(left.recordedOn))[0];
  if (!review || review.semanticDigest !== semanticDigest(term)) return "unverified";
  if (review.outcome !== "positive") return review.outcome;
  if (review.assertions.length !== Object.keys(term.terms).length) return "unsupported";
  return on <= review.nextVerificationOn ? "fresh" : "stale";
}

interface EffectiveTerm {
  term: Term;
  startsOn: string;
  endsOn: string | null;
  recordedOn: string;
}

interface Successor {
  id: string;
  predecessorId: string;
  next: Term;
  startsOn: string | null;
  recordedOn: string;
}

function sameCohort(left: Term, right: Term) {
  return left.scope === right.scope && left.subject === right.subject && left.cohort === right.cohort;
}

function effectiveTerms(base: readonly EffectiveTerm[], history: readonly Successor[]) {
  return [...base, ...history.map((entry) => ({
    term: entry.next, startsOn: entry.startsOn!, endsOn: null, recordedOn: entry.recordedOn,
  }))].map((entry) => ({
    ...entry, endsOn: history.find((edge) => edge.predecessorId === entry.term.versionId)?.startsOn ?? entry.endsOn,
  }));
}

function recordSuccessor(base: readonly EffectiveTerm[], history: readonly Successor[], input: Successor) {
  const replay = history.find((entry) => entry.id === input.id);
  if (replay) {
    assert.equal(canonicalJson(replay), canonicalJson(input), "successor replay conflict");
    return history;
  }
  const start = input.startsOn;
  assert.ok(start, "unknown effective boundary");
  const versions = effectiveTerms(base, history);
  const predecessor = versions.find((entry) => entry.term.versionId === input.predecessorId);
  assert.ok(predecessor && sameCohort(predecessor.term, input.next), "unconfirmed cohort");
  assert.ok(!versions.some((entry) => entry.term.versionId === input.next.versionId), "version identity conflict");
  assert.notEqual(semanticDigest(predecessor.term), semanticDigest(input.next), "evidence-only change");
  assert.ok(!history.some((entry) => entry.predecessorId === input.predecessorId), "overlapping successor");
  assert.ok(predecessor.recordedOn <= input.recordedOn && predecessor.startsOn < start &&
    (predecessor.endsOn === null || start <= predecessor.endsOn), "invalid successor boundary");
  assert.ok(!versions.some((entry) => entry.term.versionId !== input.predecessorId && sameCohort(entry.term, input.next) &&
    (entry.endsOn === null || entry.endsOn > start)), "overlapping cohort");
  return [...history, input];
}

function selectTerm(base: readonly EffectiveTerm[], history: readonly Successor[], subject: Term, on: string, recordedAsOf: string) {
  const known = history.filter((entry) => entry.recordedOn <= recordedAsOf);
  const eligible = effectiveTerms(base, known).filter((entry) =>
    sameCohort(entry.term, subject) && entry.recordedOn <= recordedAsOf &&
    entry.startsOn <= on && (entry.endsOn === null || on < entry.endsOn));
  assert.ok(eligible.length <= 1, "ambiguous cohort");
  return eligible[0]?.term ?? null;
}

interface Period {
  id: string;
  key: string;
  versionId: string;
  startsOn: string;
  endsOn: string;
  usage: "unknown" | { reportId: string; cumulativeMinor: number };
}

interface PeriodRequest {
  instant: string;
  ownerId: string;
  card: { ownerId: string; id: string };
  group?: { ownerId: string; id: string; cards: readonly string[] };
  benefit: Benefit;
  eligibleFrom: string;
  currentTermsVerified: boolean;
  successorEffectiveOn?: string;
  previousContinuity?: {
    terms: BenefitTerms;
    group?: PeriodRequest["group"];
  };
}

function projectPeriod(periods: readonly Period[], input: PeriodRequest) {
  assert.equal(input.ownerId, input.card.ownerId, "owner mismatch");
  const term = input.benefit.terms;
  if (!input.currentTermsVerified) return { state: "unverified" } as const;
  const group = input.group;
  if (term.cap === "shared" && (group?.ownerId !== input.ownerId || !group.cards.includes(input.card.id))) {
    return { state: "unsupported_cap" } as const;
  }
  const previous = input.previousContinuity;
  if (previous) {
    const scheduleChanged = previous.terms.cadence !== term.cadence || previous.terms.timezone !== term.timezone;
    const groupChanged = term.cap === "shared" && (
      previous.group?.ownerId !== group?.ownerId || previous.group?.id !== group?.id ||
      canonicalJson([...(previous.group?.cards ?? [])].sort()) !== canonicalJson([...(group?.cards ?? [])].sort())
    );
    if (scheduleChanged || previous.terms.cap !== term.cap || groupChanged) {
      return { state: "continuity_unknown" } as const;
    }
  }
  const scope = term.cap === "shared" ? ["group", group!.id] : ["card", input.card.id];
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: term.timezone, calendar: "iso8601", year: "numeric", month: "2-digit", day: "2-digit",
  });
  const parts = local.formatToParts(new Date(input.instant));
  const today = ["year", "month", "day"].map((part) => parts.find((item) => item.type === part)?.value).join("-");
  const window = resolveBenefitWindow({ kind: term.cadence, timezone: term.timezone }, today);
  assert.ok(window.endsOn);
  if (input.eligibleFrom > today) return { state: "ineligible" } as const;
  if (input.successorEffectiveOn && input.successorEffectiveOn > window.startsOn) {
    return { state: "continuity_unknown" } as const;
  }
  const key = canonicalJson([input.ownerId, scope, input.benefit.subject, window.startsOn]);
  const startsOn = input.eligibleFrom > window.startsOn ? input.eligibleFrom : window.startsOn;
  const expected: Period = {
    id: `fixture:${key}`, key, versionId: input.benefit.versionId,
    startsOn, endsOn: window.endsOn, usage: "unknown",
  };
  const existing = periods.filter((period) => period.key === key);
  if (existing.length > 1) return { state: "continuity_unknown" } as const;
  const period = existing[0];
  if (period && (period.versionId !== expected.versionId || period.startsOn !== startsOn || period.endsOn !== window.endsOn)) {
    return { state: "continuity_unknown" } as const;
  }
  return period ? { state: "existing", period } as const : { state: "missing", period: expected } as const;
}

function refreshCurrentPeriod(periods: readonly Period[], input: PeriodRequest) {
  const projection = projectPeriod(periods, input);
  return projection.state === "missing" ? [...periods, projection.period] : periods;
}

const benefit: Benefit = {
  scope: "benefit", subject: "fictional-credit", cohort: "public", versionId: "credit-a",
  terms: {
    allowanceMinor: 5000, currency: "USD", cadence: "calendar_quarter",
    timezone: "America/Los_Angeles", enrollmentRequired: true, cap: "shared",
  },
};
const newerBenefit: Benefit = {
  ...benefit, versionId: "credit-b", terms: { ...benefit.terms, allowanceMinor: 7000 },
};
const originalSource = Object.freeze({
  id: "fictional-source", fingerprint: "a".repeat(64), originallyRetrievedOn: "2026-10-01",
});
const firstReview: Review = {
  id: "review-a", scope: "benefit", versionId: benefit.versionId, semanticDigest: semanticDigest(benefit),
  assertions: Object.keys(benefit.terms), sourceId: originalSource.id, fingerprint: originalSource.fingerprint,
  retrievedOn: "2026-10-01", approvedOn: "2026-10-02", recordedOn: "2026-10-02",
  nextVerificationOn: "2027-01-05", reviewer: "fictional-reviewer", outcome: "positive",
};
const secondReview: Review = {
  ...firstReview, id: "review-b", retrievedOn: "2027-01-03", approvedOn: "2027-01-04",
  recordedOn: "2027-01-04", nextVerificationOn: "2027-04-05",
};

test("evidence can reobserve the original fingerprint and replay without changing terms or citations", () => {
  const before = recordReview([], benefit, originalSource, firstReview);
  const after = recordReview(before, benefit, originalSource, secondReview);
  assert.equal(after.length, 2);
  assert.equal(after[0]?.retrievedOn, originalSource.originallyRetrievedOn);
  assert.equal(after[1]?.retrievedOn, "2027-01-03");
  assert.equal(evidence(benefit, after, "2027-01-03", "2027-01-08"), "stale");
  assert.equal(evidence(benefit, after, "2027-01-08", "2027-01-08"), "fresh");
  assert.equal(recordReview(after, benefit, originalSource, { ...secondReview, assertions: [...secondReview.assertions].reverse() }), after);
  assert.throws(() => recordReview(after, benefit, originalSource, { ...secondReview, reviewer: "other" }), /identity conflict/);
  assert.throws(() => recordReview(before, benefit, originalSource, { ...secondReview, semanticDigest: semanticDigest(newerBenefit) }), /digest mismatch/);
  assert.throws(() => recordReview(before, benefit, originalSource, { ...secondReview, fingerprint: "b".repeat(64) }), /fingerprint mismatch/);
});

test("a dispute or partial review dominates an earlier positive and cannot refresh linked scope", () => {
  const before = recordReview([], benefit, originalSource, firstReview);
  const weakReviews = [
    { ...secondReview, outcome: "disputed" as const, assertions: ["allowanceMinor"] },
    { ...secondReview, assertions: ["allowanceMinor"] },
  ];
  for (const [index, weak] of weakReviews.entries()) {
    const after = recordReview(before, benefit, originalSource, weak);
    assert.equal(evidence(benefit, after, "2027-01-04", "2027-01-04"), index === 0 ? "disputed" : "unsupported");
    assert.throws(() => recordReview(after, benefit, originalSource, { ...weak, id: "same-day" }), /ambiguous review order/);
  }
  const earning: Term = {
    scope: "earning", subject: "fictional-dining", cohort: "public", versionId: "earning-a",
    terms: { productVersionId: "product-a", category: "dining", multiplier: "2" },
  };
  const product: Term = {
    scope: "product", subject: "fictional-card", cohort: "public", versionId: benefit.versionId,
    terms: { annualFeeMinor: 9500, currency: "USD" },
  };
  const productReviews = recordReview(before, product, originalSource, {
    ...firstReview, id: "product-review", scope: "product", semanticDigest: semanticDigest(product),
    assertions: ["annualFeeMinor", "currency"],
  });
  assert.equal(evidence(earning, before, "2027-01-04", "2027-01-04"), "unverified");
  assert.equal(evidence(earning, productReviews, "2027-01-04", "2027-01-04"), "unverified");
  assert.equal(evidence(product, productReviews, "2027-01-04", "2027-01-04"), "fresh");
  assert.equal(evidence(benefit, productReviews, "2027-01-04", "2027-01-04"), "fresh");
  assert.notEqual(semanticDigest(earning), semanticDigest({ ...earning, terms: { ...earning.terms, productVersionId: "product-b" } }));
});

test("selection preserves effective and recorded history and rejects ambiguous successor writes", () => {
  const base = [{ term: benefit, startsOn: "2026-10-01", endsOn: null, recordedOn: "2026-10-01" }];
  const successor: Successor = {
    id: "successor-b", predecessorId: benefit.versionId, next: newerBenefit,
    startsOn: "2027-01-01", recordedOn: "2027-01-04",
  };
  const history = recordSuccessor(base, [], successor);
  assert.equal(recordSuccessor(base, history, successor), history);
  assert.equal(selectTerm(base, history, benefit, "2026-12-31", "2027-01-04"), benefit);
  assert.equal(selectTerm(base, history, benefit, "2027-01-01", "2027-01-03"), benefit);
  assert.equal(selectTerm(base, history, benefit, "2027-01-01", "2027-01-04"), newerBenefit);
  assert.equal(selectTerm(base, history, { ...benefit, cohort: "targeted" }, "2027-01-04", "2027-01-04"), null);
  assert.throws(() => recordSuccessor(base, [], { ...successor, startsOn: null }), /unknown effective boundary/);
  assert.throws(() => recordSuccessor(base, history, { ...successor, startsOn: "2027-04-01" }), /replay conflict/);
  assert.throws(() => recordSuccessor(base, history, { ...successor, id: "other", next: { ...newerBenefit, versionId: "rival" } }), /overlapping successor/);
  assert.throws(() => recordSuccessor(base, [], { ...successor, next: { ...newerBenefit, cohort: "targeted" } }), /unconfirmed cohort/);
  assert.throws(() => selectTerm([...base, { ...base[0]!, term: newerBenefit }], [], benefit, "2027-01-04", "2027-01-04"), /ambiguous cohort/);
  const third = { ...newerBenefit, versionId: "credit-c", terms: { ...newerBenefit.terms, allowanceMinor: 8000 } };
  const scheduled = recordSuccessor(base, history, {
    id: "successor-c", predecessorId: newerBenefit.versionId, next: third,
    startsOn: "2027-04-01", recordedOn: "2027-03-02",
  });
  assert.equal(selectTerm(base, scheduled, benefit, "2027-03-31", "2027-03-31"), newerBenefit);
  assert.equal(selectTerm(base, scheduled, benefit, "2027-04-01", "2027-03-31"), third);
});

const request: PeriodRequest = {
  instant: "2027-01-01T07:59:59.999Z", ownerId: "alice", card: { ownerId: "alice", id: "first" },
  group: { ownerId: "alice", id: "shared", cards: ["first", "second"] }, benefit, eligibleFrom: "2026-10-20",
  currentTermsVerified: true,
};

for (const cadence of ["calendar_quarter", "calendar_year"] as const) {
  test(`${cadence} rolls over once at local midnight and preserves a cumulative report`, () => {
    const before = { ...request, benefit: { ...benefit, terms: { ...benefit.terms, cadence } } };
    const after = { ...before, instant: "2027-01-01T08:00:00.000Z" };
    const original = refreshCurrentPeriod([], before)[0]!;
    assert.equal(original.startsOn, "2026-10-20");
    const naturalStart = cadence === "calendar_quarter" ? "2026-10-01" : "2026-01-01";
    assert.equal(original.key, canonicalJson(["alice", ["group", "shared"], benefit.subject, naturalStart]));
    const history = [{ ...original, usage: { reportId: "report-a", cumulativeMinor: 1700 } }];
    assert.equal(projectPeriod(history, after).state, "missing");
    assert.equal(history.length, 1);
    const periods = refreshCurrentPeriod(history, after);
    assert.equal(periods.length, 2);
    assert.equal(periods[0], history[0]);
    assert.equal(periods[1]?.startsOn, "2027-01-01");
    assert.equal(periods[1]?.usage, "unknown");
    assert.equal(refreshCurrentPeriod(periods, { ...after, card: { ownerId: "alice", id: "second" } }), periods);
    assert.equal(refreshCurrentPeriod(periods, after), periods);
  });
}

test("read paths withhold a missing shared group, stale evidence and unresolved mid-window changes", () => {
  const withoutGroup = { ...request, group: undefined };
  assert.deepEqual(projectPeriod([], withoutGroup), { state: "unsupported_cap" });
  assert.deepEqual(refreshCurrentPeriod([], withoutGroup), []);
  assert.deepEqual(projectPeriod([], { ...request, currentTermsVerified: false }), { state: "unverified" });
  assert.throws(() => projectPeriod([], { ...request, ownerId: "bob" }), /owner mismatch/);
  const periods = refreshCurrentPeriod([], request);
  const change = { ...request, benefit: newerBenefit, successorEffectiveOn: "2026-12-15" };
  assert.deepEqual(projectPeriod(periods, change), { state: "continuity_unknown" });
  assert.equal(refreshCurrentPeriod(periods, change), periods);
  assert.equal(projectPeriod([...periods, ...periods], request).state, "continuity_unknown");
});

test("a known cap or schedule change blocks a new logical period pending reconciliation", () => {
  const existing = refreshCurrentPeriod([], request);
  const group = request.group!;
  const confirmed = { ...request, previousContinuity: { terms: benefit.terms, group } };
  assert.equal(projectPeriod(existing, { ...confirmed, group: { ...group, cards: ["second", "first"] } }).state, "existing");
  const changes: PeriodRequest[] = [
    { ...confirmed, group: { ...group, id: "rekeyed" } },
    { ...confirmed, group: { ...group, cards: ["first"] } },
    { ...confirmed, group: { ...group, cards: [...group.cards, "third"] } },
    { ...confirmed, benefit: { ...benefit, terms: { ...benefit.terms, cap: "card" } } },
    { ...confirmed, benefit: { ...benefit, terms: { ...benefit.terms, cadence: "calendar_year" } } },
    { ...confirmed, benefit: { ...benefit, terms: { ...benefit.terms, timezone: "America/New_York" } } },
  ];
  for (const changed of changes) {
    assert.equal(projectPeriod(existing, changed).state, "continuity_unknown");
    assert.equal(refreshCurrentPeriod(existing, changed), existing);
  }
});

test("reverification reuses the existing period ID and an aligned successor leaves old usage on its version", () => {
  const prior = refreshCurrentPeriod([], request)[0]!;
  const before = [{ ...prior, usage: { reportId: "prior-report", cumulativeMinor: 1200 } }];
  const afterBoundary = { ...request, instant: "2027-01-04T20:00:00.000Z" };
  const untouched = refreshCurrentPeriod(before, { ...afterBoundary, currentTermsVerified: false });
  assert.equal(untouched, before);
  const current = refreshCurrentPeriod(before, afterBoundary);
  const renewed = recordReview(recordReview([], benefit, originalSource, firstReview), benefit, originalSource, secondReview);
  assert.equal(refreshCurrentPeriod(current, {
    ...afterBoundary, currentTermsVerified: evidence(benefit, renewed, "2027-01-06", "2027-01-06") === "fresh",
  }), current);
  const successor = refreshCurrentPeriod(before, { ...afterBoundary, benefit: newerBenefit, successorEffectiveOn: "2027-01-01" });
  assert.equal(successor[0], before[0]);
  assert.equal(successor[0]?.versionId, benefit.versionId);
  assert.equal(successor[1]?.versionId, newerBenefit.versionId);
  assert.equal(successor[1]?.id, current[1]?.id);
  assert.equal(projectPeriod(current, { ...afterBoundary, benefit: newerBenefit, successorEffectiveOn: "2027-01-01" }).state, "continuity_unknown");
});
