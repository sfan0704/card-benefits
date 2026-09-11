import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  listCurrentUserCardBenefits,
  ManualBenefitError,
  normalizeReportedBenefitTotal,
  setCurrentUserBenefitAttentionState,
  setCurrentUserBenefitEnrollment,
  setCurrentUserBenefitTotal,
} from "../../src/server/benefits/manual-benefit-adapter.ts";

const CARD_ID = "a1111111-1111-4111-8111-111111111111";
const PERIOD_ID = "b2222222-2222-4222-8222-222222222222";
const BENEFIT_ID = "c3333333-3333-4333-8333-333333333333";
const EVENT_ID = "d4444444-4444-4444-8444-444444444444";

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

const benefitRow = {
  period_id: PERIOD_ID,
  benefit_definition_id: BENEFIT_ID,
  benefit_name: "Monthly entertainment credit",
  starts_on: "2026-08-01",
  ends_on: "2026-09-01",
  allowance: "25.00",
  unit: "currency",
  currency: "USD",
  timezone: "America/New_York",
  instructions: "Use an eligible reviewed service.",
  usage_state: "partial",
  used_amount: "8.33",
  remaining_amount: "16.67",
  event_count: 1,
  enrollment_required: true,
  enrollment_state: "not_enrolled",
  enrollment_event_count: 1,
};

const reportRow = { period_id: PERIOD_ID, last_reported_on: "2026-08-15", last_reported_at: "2026-08-15T14:30:00.000Z", provenance: "user_reported", confidence: "confirmed" };

function reportResponse(name: string) {
  return name === "list_current_user_benefit_usage_reports" ? { data: [reportRow], error: null } : null;
}

describe("manual benefit usage server adapter", () => {
  it("normalizes a cumulative decimal total and rejects ambiguous input", () => {
    assert.equal(normalizeReportedBenefitTotal(" 8.330 "), "8.33");
    assert.equal(normalizeReportedBenefitTotal("0"), "0");

    for (const invalid of ["", "-1", "1e2", "NaN", "1,000", "x".repeat(65), 4]) {
      assert.throws(
        () => normalizeReportedBenefitTotal(invalid),
        (error: unknown) => error instanceof ManualBenefitError && error.code === "INVALID_INPUT",
      );
    }
  });

  it("lists a well-formed owner-scoped benefit without accepting an owner id", async () => {
    let observedArgs: Record<string, unknown> | undefined;
    const client = fakeClient(async (name, args) => {
      const report = reportResponse(name);
      if (report) return report;
      assert.equal(name, "list_current_user_card_benefits");
      observedArgs = args;
      return { data: [benefitRow], error: null };
    });

    const benefits = await listCurrentUserCardBenefits(client, CARD_ID);

    assert.equal(benefits.length, 1);
    assert.deepEqual(benefits[0], {
      periodId: PERIOD_ID,
      benefitDefinitionId: BENEFIT_ID,
      benefitName: "Monthly entertainment credit",
      startsOn: "2026-08-01",
      endsOn: "2026-09-01",
      allowance: "25",
      unit: "currency",
      currency: "USD",
      timezone: "America/New_York",
      instructions: "Use an eligible reviewed service.",
      usageState: "partial",
      usedAmount: "8.33",
      remainingAmount: "16.67",
      eventCount: 1,
      enrollmentRequired: true,
      enrollmentState: "not_enrolled",
      enrollmentEventCount: 1,
      lastReportedOn: "2026-08-15",
      lastReportedAt: "2026-08-15T14:30:00.000Z",
      usageProvenance: "user_reported",
    });
    assert.deepEqual(observedArgs, { input_card_id: CARD_ID });
  });

  it("appends a reported total using only the period id and cumulative value", async () => {
    let observedArgs: Record<string, unknown> | undefined;
    const client = fakeClient(async (name, args) => {
      assert.equal(name, "set_current_user_benefit_total");
      observedArgs = args;
      return { data: EVENT_ID, error: null };
    });

    assert.equal(await setCurrentUserBenefitTotal(client, PERIOD_ID, "5.00"), EVENT_ID);
    assert.deepEqual(observedArgs, {
      input_benefit_period_id: PERIOD_ID,
      input_reported_total: "5",
    });
    for (const prohibited of ["owner", "transaction", "merchant", "balance", "card_number", "access_token"]) {
      assert.equal(Object.keys(observedArgs ?? {}).some((key) => key.includes(prohibited)), false);
    }
  });

  it("keeps unknown distinct from a confirmed zero total", async () => {
    const client = fakeClient(async (name) => name === "list_current_user_benefit_usage_reports" ? { data: [reportRow], error: null } : ({
      data: [
        { ...benefitRow, usage_state: "unknown", used_amount: null, remaining_amount: null, event_count: "0" },
        { ...benefitRow, period_id: EVENT_ID, usage_state: "unused", used_amount: 0, remaining_amount: 25 },
      ],
      error: null,
    }));

    const [unknown, unused] = await listCurrentUserCardBenefits(client, CARD_ID);
    assert.equal(unknown?.usedAmount, null);
    assert.equal(unused?.usedAmount, "0");
  });

  it("updates enrollment and attention through narrow owner-derived commands", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = [];
    const client = fakeClient(async (name, args) => {
      calls.push({ name, args });
      return { data: "1", error: null };
    });

    assert.equal(await setCurrentUserBenefitEnrollment(client, PERIOD_ID, "enrolled"), 1);
    assert.equal(await setCurrentUserBenefitAttentionState(client, PERIOD_ID, "skipped"), 1);
    assert.deepEqual(calls, [
      {
        name: "set_current_user_benefit_enrollment",
        args: { input_benefit_period_id: PERIOD_ID, input_state: "enrolled" },
      },
      {
        name: "set_current_user_benefit_attention_state",
        args: { input_benefit_period_id: PERIOD_ID, input_state: "skipped" },
      },
    ]);
    for (const call of calls) {
      for (const prohibited of ["owner", "transaction", "merchant", "balance", "card_number", "access_token"]) {
        assert.equal(Object.keys(call.args ?? {}).some((key) => key.includes(prohibited)), false);
      }
    }
  });

  it("rejects unsupported enrollment and attention states before an RPC call", async () => {
    const client = fakeClient(async () => {
      throw new Error("RPC should not be called");
    });

    await assert.rejects(
      setCurrentUserBenefitEnrollment(client, PERIOD_ID, "selected_option"),
      (error: unknown) => error instanceof ManualBenefitError && error.code === "INVALID_INPUT",
    );
    await assert.rejects(
      setCurrentUserBenefitAttentionState(client, PERIOD_ID, "completed"),
      (error: unknown) => error instanceof ManualBenefitError && error.code === "INVALID_INPUT",
    );
  });

  it("fails closed for malformed rows, direct ids, and RPC failures", async () => {
    const malformed = fakeClient(async (name) => name === "list_current_user_benefit_usage_reports" ? { data: [reportRow], error: null } : ({ data: [{ ...benefitRow, remaining_amount: "99" }], error: null }));
    await assert.rejects(
      listCurrentUserCardBenefits(malformed, CARD_ID),
      (error: unknown) => error instanceof ManualBenefitError && error.code === "LIST_FAILED",
    );

    const failed = fakeClient(async () => ({ data: null, error: { message: "redacted" } }));
    await assert.rejects(
      setCurrentUserBenefitTotal(failed, PERIOD_ID, "5"),
      (error: unknown) => error instanceof ManualBenefitError && error.code === "UPDATE_FAILED",
    );

    await assert.rejects(
      listCurrentUserCardBenefits(failed, "not-a-uuid"),
      (error: unknown) => error instanceof ManualBenefitError && error.code === "INVALID_INPUT",
    );
    await assert.rejects(
      setCurrentUserBenefitEnrollment(failed, PERIOD_ID, "enrolled"),
      (error: unknown) => error instanceof ManualBenefitError && error.code === "UPDATE_FAILED",
    );
  });
});
