import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  buildUseSoonDashboard,
  listCurrentUserUseSoonBenefits,
  UseSoonError,
} from "../../src/server/use-soon/use-soon-adapter.ts";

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
          catalog_status: "stale",
          catalog_next_verification_on: "2026-08-01",
        }),
      ],
      error: null,
    }));

    const benefits = await listCurrentUserUseSoonBenefits(client);
    const dashboard = buildUseSoonDashboard(benefits, "2026-08-16");

    assert.deepEqual(dashboard.items.map(({ title }) => title), ["Soon unknown", "Later high value", "Stale catalog"]);
    assert.equal(dashboard.unknownUsageCount, 1);
    assert.equal(dashboard.dueSoonCount, 3);
    assert.equal(dashboard.catalogReviewCount, 1);
    assert.equal(dashboard.enrollmentAttentionCount, 0);
    assert.match(dashboard.items[0]?.valueLabel ?? "", /Up to \$25/);
    assert.match(dashboard.items[1]?.valueLabel ?? "", /\$500\.00 confirmed remaining/);
    assert.match(dashboard.items[2]?.detail ?? "", /Catalog terms need review/);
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

    const dashboard = buildUseSoonDashboard(await listCurrentUserUseSoonBenefits(client), "2026-08-16");
    assert.deepEqual(dashboard.items.map(({ title }) => title), ["Enrollment setup", "Due tomorrow"]);
    assert.equal(dashboard.enrollmentAttentionCount, 1);
    assert.equal(dashboard.items[0]?.tone, "setup");
    assert.equal(dashboard.items[0]?.actionLabel, "Update enrollment");
    assert.match(dashboard.items[0]?.detail ?? "", /Confirm whether this benefit is enrolled/);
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
      () => buildUseSoonDashboard([benefit!, benefit!], "2026-08-16"),
      (error: unknown) => error instanceof UseSoonError,
    );
  });
});
