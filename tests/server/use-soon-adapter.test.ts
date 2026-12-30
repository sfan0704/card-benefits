import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  listCurrentUserUseSoonBenefits,
  reconfirmCurrentUserUseSoonUsage,
  UseSoonError,
} from "../../src/server/use-soon/use-soon-adapter.ts";

import { buildUseSoonDashboard } from "../../src/server/view-models/use-soon.ts";

const NOW = new Date("2026-08-16T14:00:00.000Z");
const CARD_ID = "a1111111-1111-4111-8111-111111111111";
const BENEFIT_ID = "b2222222-2222-4222-8222-222222222222";

function periodId(suffix: string): string {
  return `c3333333-3333-4333-8333-${suffix.padStart(12, "3")}`;
}

function benefitRow(overrides: Record<string, unknown> = {}) {
  return {
    period_id: periodId("1"),
    user_card_id: CARD_ID,
    issuer_name: "Example Bank",
    product_name: "Example Rewards Card",
    nickname: "Travel card",
    benefit_definition_id: BENEFIT_ID,
    benefit_name: "Monthly credit",
    starts_on: "2026-08-01",
    ends_on: "2026-09-01",
    allowance: "25.00",
    unit: "currency",
    currency: "USD",
    timezone: "America/New_York",
    instructions: "Use the reviewed eligible services.",
    usage_state: "partial",
    used_amount: "8.33",
    remaining_amount: "16.67",
    event_count: 1,
    enrollment_required: false,
    enrollment_state: "not_required",
    enrollment_event_count: 0,
    catalog_status: "verified",
    catalog_verified_on: "2026-08-02",
    catalog_next_verification_on: "2027-08-02",
    ...overrides,
  };
}

function reportRows(periodIds: string[]) {
  return periodIds.map((id) => ({ period_id: id, last_reported_on: "2026-08-15", last_reported_at: "2026-08-15T14:30:00.000Z", provenance: "user_reported", confidence: "confirmed" }));
}

function fakeClient(
  handler: (name: string, args: Record<string, unknown> | undefined) => Promise<{ data: unknown; error: unknown }>,
): SupabaseClient {
  return {
    schema(schemaName: string) {
      assert.equal(schemaName, "app");
      return {
        rpc(name: string, args?: Record<string, unknown>) {
          return handler(name, args);
        },
      };
    },
  } as unknown as SupabaseClient;
}

describe("owner-scoped Use Soon adapter", () => {
  it("lists a narrow benefit queue without accepting an owner id", async () => {
    let observedArgs: Record<string, unknown> | undefined;
    const client = fakeClient(async (name, args) => {
      if (name === "list_current_user_benefit_usage_reports") return { data: reportRows([periodId("1")]), error: null };
      assert.equal(name, "list_current_user_use_soon_benefits");
      observedArgs = args;
      return { data: [benefitRow()], error: null };
    });

    const benefits = await listCurrentUserUseSoonBenefits(client);

    assert.equal(observedArgs, undefined);
    assert.equal(benefits.length, 1);
    assert.deepEqual(benefits[0], {
      periodId: periodId("1"),
      cardId: CARD_ID,
      issuerName: "Example Bank",
      productName: "Example Rewards Card",
      nickname: "Travel card",
      benefitDefinitionId: BENEFIT_ID,
      benefitName: "Monthly credit",
      startsOn: "2026-08-01",
      endsOn: "2026-09-01",
      allowance: "25",
      unit: "currency",
      currency: "USD",
      timezone: "America/New_York",
      instructions: "Use the reviewed eligible services.",
      usageState: "partial",
      usedAmount: "8.33",
      remainingAmount: "16.67",
      eventCount: 1,
      enrollmentRequired: false,
      enrollmentState: "not_required",
      enrollmentEventCount: 0,
      catalogStatus: "verified",
      catalogVerifiedOn: "2026-08-02",
      catalogNextVerificationOn: "2027-08-02",
      lastReportedOn: "2026-08-15",
      lastReportedAt: "2026-08-15T14:30:00.000Z",
      usageProvenance: "user_reported",
      usageConfidence: "confirmed",
    });
  });

  it("keeps unknown distinct from unused and ranks deadlines deterministically", async () => {
    const ids = [periodId("3"), periodId("2"), periodId("4")];
    const client = fakeClient(async (name) => name === "list_current_user_benefit_usage_reports" ? { data: reportRows(ids), error: null } : ({
      data: [
        benefitRow({
          period_id: periodId("3"),
          benefit_name: "Later high value",
          ends_on: "2026-09-15",
          allowance: 500,
          used_amount: 0,
          remaining_amount: 500,
          usage_state: "unused",
        }),
        benefitRow({
          period_id: periodId("2"),
          benefit_name: "Soon unknown",
          ends_on: "2026-08-20",
          usage_state: "unknown",
          used_amount: null,
          remaining_amount: null,
          event_count: "0",
        }),
        benefitRow({
          period_id: periodId("4"),
          benefit_name: "Stale catalog",
          ends_on: "2026-08-18",
          enrollment_required: true,
          enrollment_state: "not_enrolled",
          catalog_status: "stale",
          catalog_next_verification_on: "2026-08-01",
        }),
      ],
      error: null,
    }));

    const benefits = await listCurrentUserUseSoonBenefits(client);
    const dashboard = buildUseSoonDashboard(benefits, NOW);

    assert.deepEqual(dashboard.items.map(({ title }) => title), ["Stale catalog", "Soon unknown", "Later high value"]);
    assert.equal(dashboard.reportedUsdSubtotal, "500");
    assert.equal(dashboard.nearestDeadline, "2026-09-14");
    assert.equal(dashboard.items[0]?.actionLabel, "Review benefit terms");
    assert.equal(dashboard.items[0]?.dueLabel, null);
    assert.match(dashboard.items[0]?.detail ?? "", /Catalog terms need review/);
    assert.match(dashboard.items[0]?.valueLabel ?? "", /Previously listed allowance/);
    assert.match(dashboard.items[0]?.reportLabel ?? "", /Past report.*\$8.33 used on Aug 15/);
    assert.match(dashboard.items[1]?.valueLabel ?? "", /Period allowance \$25/);
    assert.match(dashboard.items[1]?.dueLabel ?? "", /Period ends/);
    assert.match(dashboard.items[2]?.valueLabel ?? "", /\$500\.00 remaining based on your report/);
    assert.match(dashboard.items[2]?.dueLabel ?? "", /Use by/);
  });

  it("ranks missing enrollment before ordinary expiration urgency", async () => {
    const ids = [periodId("8"), periodId("9")];
    const client = fakeClient(async (name) => name === "list_current_user_benefit_usage_reports" ? { data: reportRows(ids), error: null } : ({
      data: [
        benefitRow({
          period_id: periodId("8"),
          benefit_name: "Due tomorrow",
          ends_on: "2026-08-18",
        }),
        benefitRow({
          period_id: periodId("9"),
          benefit_name: "Enrollment setup",
          ends_on: "2026-12-31",
          enrollment_required: true,
          enrollment_state: "unknown",
        }),
      ],
      error: null,
    }));

    const dashboard = buildUseSoonDashboard(await listCurrentUserUseSoonBenefits(client), NOW);
    assert.deepEqual(dashboard.items.map(({ title }) => title), ["Enrollment setup", "Due tomorrow"]);
    assert.equal(dashboard.reportedUsdSubtotal, "16.67");
    assert.match(dashboard.items[0]?.dueLabel ?? "", /Period ends/);
    assert.equal(dashboard.items[0]?.tone, "setup");
    assert.equal(dashboard.items[0]?.actionLabel, "Update enrollment");
    assert.match(dashboard.items[0]?.detail ?? "", /Confirm whether this benefit is enrolled/);
  });

  it("withdraws the stale remainder for the original mixed $140 scenario", async () => {
    const stale = benefitRow({
      allowance: "100",
      used_amount: "60",
      remaining_amount: "40",
      enrollment_required: true,
      enrollment_state: "unknown",
      catalog_next_verification_on: "2026-08-01",
    });
    const unknown = benefitRow({
      period_id: periodId("2"),
      allowance: "100",
      used_amount: null,
      remaining_amount: null,
      usage_state: "unknown",
      event_count: 0,
    });
    const client = fakeClient(async (name) => ({
      data: name === "list_current_user_benefit_usage_reports" ? reportRows([periodId("1")]) : [stale, unknown],
      error: null,
    }));
    const dashboard = buildUseSoonDashboard(await listCurrentUserUseSoonBenefits(client), NOW);

    assert.equal(dashboard.reportedUsdSubtotal, null);
    assert.equal(dashboard.nearestDeadline, null);
    assert.equal(dashboard.items[0]?.actionLabel, "Review benefit terms");
    assert.equal(dashboard.items[0]?.dueLabel, null);
    assert.match(dashboard.items[0]?.reportLabel ?? "", /\$60.00 used/);
    assert.match(dashboard.items[1]?.eyebrow ?? "", /Usage unknown/);
    assert.equal(dashboard.staleReports.length, 0);
  });

  it("offers reconfirmation only on a stale dated manual amount and leaves catalog review in place", async () => {
    const client = fakeClient(async (name) => ({
      data: name === "list_current_user_benefit_usage_reports" ? reportRows([periodId("1"), periodId("3")]) : [
        benefitRow({ catalog_next_verification_on: null }),
        benefitRow({ period_id: periodId("2") }),
        benefitRow({ period_id: periodId("3"), usage_state: "unknown", used_amount: null, remaining_amount: null, event_count: 0 }),
      ],
      error: null,
    }));
    const benefits = await listCurrentUserUseSoonBenefits(client);
    const dashboard = buildUseSoonDashboard(benefits, new Date("2026-08-24T15:00:00Z"));

    assert.equal(dashboard.reportedUsdSubtotal, null);
    assert.equal(dashboard.items[0]?.actionLabel, "Review benefit terms");
    assert.match(dashboard.items[1]?.reportLabel ?? "", /Stored usage total/);
    assert.deepEqual(dashboard.staleReports.map(({ id, reportedTotal }) => ({ id, reportedTotal })), [
      { id: periodId("1"), reportedTotal: "8.33" },
    ]);
    const reconfirmed = { ...benefits[0]!, lastReportedOn: "2026-08-24", lastReportedAt: "2026-08-24T14:30:00Z" };
    const after = buildUseSoonDashboard([reconfirmed], new Date("2026-08-24T15:00:00Z"));
    assert.equal(after.staleReports.length, 0);
    assert.equal(after.items[0]?.actionLabel, "Review benefit terms");
    assert.equal(after.reportedUsdSubtotal, null);
  });

  it("writes only the displayed stale manual total, including explicit zero", async () => {
    const expected = { periodId: periodId("1"), reportedAt: "2026-08-15T14:30:00.000Z", reportedTotal: "0" };
    const staleNow = new Date("2026-08-24T15:00:00Z");
    const [report] = reportRows([periodId("1")]);
    const [foreignReport] = reportRows([periodId("2")]);
    const zero = benefitRow({ usage_state: "unused", used_amount: "0", remaining_amount: "25" });
    const foreign = { ...zero, period_id: periodId("2") };
    let writes = 0;
    const clientWith = (benefits: unknown[], reports: unknown[]) => fakeClient(async (name, args) => {
      if (name === "list_current_user_use_soon_benefits") return { data: benefits, error: null };
      if (name === "list_current_user_benefit_usage_reports") return { data: reports, error: null };
      assert.equal(name, "set_current_user_benefit_total");
      assert.deepEqual(args, { input_benefit_period_id: periodId("1"), input_reported_total: "0" });
      writes += 1;
      return { data: periodId("5"), error: null };
    });

    const valid = clientWith([zero], [report]);
    assert.equal(await reconfirmCurrentUserUseSoonUsage(valid, { ...expected, periodId: "invalid" }, staleNow), null);
    assert.equal(await reconfirmCurrentUserUseSoonUsage(valid, { ...expected, reportedAt: null }, staleNow), null);
    assert.equal(await reconfirmCurrentUserUseSoonUsage(valid, { ...expected, reportedTotal: null }, staleNow), null);
    assert.equal(await reconfirmCurrentUserUseSoonUsage(valid, { ...expected, reportedTotal: "8.33" }, staleNow), null);
    assert.equal(await reconfirmCurrentUserUseSoonUsage(valid, { ...expected, reportedAt: "2026-08-14T14:30:00.000Z" }, staleNow), null);
    assert.equal(await reconfirmCurrentUserUseSoonUsage(valid, expected, NOW), null);
    assert.equal(await reconfirmCurrentUserUseSoonUsage(clientWith([foreign], [foreignReport]), expected, staleNow), null);
    assert.equal(await reconfirmCurrentUserUseSoonUsage(clientWith([zero], []), expected, staleNow), null);
    const inferred = clientWith([zero], [{ ...report, provenance: "transaction_inferred" }]);
    assert.equal(await reconfirmCurrentUserUseSoonUsage(inferred, expected, staleNow), null);
    assert.equal(writes, 0);

    assert.equal(await reconfirmCurrentUserUseSoonUsage(valid, expected, staleNow), CARD_ID);
    assert.equal(writes, 1);
  });

  it("fails closed for malformed rows, duplicate periods, and RPC errors", async () => {
    const malformed = fakeClient(async (name) => name === "list_current_user_benefit_usage_reports" ? { data: reportRows([periodId("1")]), error: null } : ({
      data: [benefitRow({ remaining_amount: "99" })],
      error: null,
    }));
    await assert.rejects(
      listCurrentUserUseSoonBenefits(malformed),
      (error: unknown) => error instanceof UseSoonError,
    );

    const failed = fakeClient(async () => ({ data: null, error: { message: "redacted" } }));
    await assert.rejects(
      listCurrentUserUseSoonBenefits(failed),
      (error: unknown) => error instanceof UseSoonError,
    );

    const validClient = fakeClient(async (name) => name === "list_current_user_benefit_usage_reports" ? { data: reportRows([periodId("1")]), error: null } : ({ data: [benefitRow()], error: null }));
    const [benefit] = await listCurrentUserUseSoonBenefits(validClient);
    assert.throws(
      () => buildUseSoonDashboard([benefit!, benefit!], NOW),
      (error: unknown) => error instanceof UseSoonError,
    );
  });
});
