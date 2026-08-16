import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  CatalogMatchError,
  confirmCurrentUserCardProduct,
  getCurrentUserCardCatalogStatus,
  listSupportedCatalogProducts,
} from "../../src/server/catalog/catalog-match-adapter.ts";

const CARD_ID = "a1000000-0000-4000-8000-000000000001";
const PRODUCT_ID = "b2000000-0000-4000-8000-000000000002";
const PRODUCT_VERSION_ID = "c3000000-0000-4000-8000-000000000003";
const BENEFIT_ID = "d4000000-0000-4000-8000-000000000004";
const BENEFIT_VERSION_ID = "e5000000-0000-4000-8000-000000000005";

function productRow(overrides: Record<string, unknown> = {}) {
  return {
    card_product_id: PRODUCT_ID,
    issuer_name: "Example Bank",
    product_name: "Example Rewards Card",
    network: "Example Network",
    card_product_version_id: PRODUCT_VERSION_ID,
    annual_fee: "95.00",
    currency: "USD",
    catalog_status: "verified",
    catalog_verified_on: "2026-08-02",
    catalog_next_verification_on: "2027-08-02",
    package_kind: "production",
    benefits: [{
      benefitDefinitionId: BENEFIT_ID,
      benefitVersionId: BENEFIT_VERSION_ID,
      name: "Monthly credit",
      allowance: 25,
      unit: "currency",
      currency: "USD",
      scheduleKind: "calendar_month",
      timezone: "America/New_York",
      instructions: "Use an eligible reviewed service.",
      enrollmentRequired: false,
      generationStatus: "ready",
    }],
    ...overrides,
  };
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

describe("supported catalog matching adapter", () => {
  it("lists strict reviewed catalog projections without an owner parameter", async () => {
    let observedArgs: Record<string, unknown> | undefined;
    const client = fakeClient(async (name, args) => {
      assert.equal(name, "list_supported_card_products");
      observedArgs = args;
      return { data: [productRow()], error: null };
    });

    const [product] = await listSupportedCatalogProducts(client);

    assert.equal(observedArgs, undefined);
    assert.deepEqual(product, {
      cardProductId: PRODUCT_ID,
      issuerName: "Example Bank",
      productName: "Example Rewards Card",
      network: "Example Network",
      cardProductVersionId: PRODUCT_VERSION_ID,
      annualFee: "95",
      currency: "USD",
      catalogStatus: "verified",
      catalogVerifiedOn: "2026-08-02",
      catalogNextVerificationOn: "2027-08-02",
      packageKind: "production",
      benefits: [{
        benefitDefinitionId: BENEFIT_ID,
        benefitVersionId: BENEFIT_VERSION_ID,
        name: "Monthly credit",
        allowance: "25",
        unit: "currency",
        currency: "USD",
        scheduleKind: "calendar_month",
        timezone: "America/New_York",
        instructions: "Use an eligible reviewed service.",
        enrollmentRequired: false,
        generationStatus: "ready",
      }],
    });
  });

  it("reads owner-derived card status and confirms only card and product identifiers", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = [];
    const client = fakeClient(async (name, args) => {
      calls.push({ name, args });
      if (name === "get_current_user_card_catalog_status") {
        return {
          data: [{
            card_product_id: null,
            assigned_version_id: null,
            generated_period_count: "0",
            setup_required_count: 0,
          }],
          error: null,
        };
      }
      return {
        data: [{
          confirmed_card_product_id: PRODUCT_ID,
          assigned_version_id: PRODUCT_VERSION_ID,
          generated_period_count: "1",
          setup_required_count: 0,
        }],
        error: null,
      };
    });

    assert.deepEqual(await getCurrentUserCardCatalogStatus(client, CARD_ID), {
      cardProductId: null,
      assignedVersionId: null,
      generatedPeriodCount: 0,
      setupRequiredCount: 0,
    });
    assert.deepEqual(await confirmCurrentUserCardProduct(client, CARD_ID, PRODUCT_ID), {
      cardProductId: PRODUCT_ID,
      assignedVersionId: PRODUCT_VERSION_ID,
      generatedPeriodCount: 1,
      setupRequiredCount: 0,
    });
    assert.deepEqual(calls, [
      { name: "get_current_user_card_catalog_status", args: { input_card_id: CARD_ID } },
      {
        name: "confirm_current_user_card_product",
        args: { input_card_id: CARD_ID, input_card_product_id: PRODUCT_ID },
      },
    ]);
    assert.equal(JSON.stringify(calls).includes("owner"), false);
  });

  it("fails closed for invalid identifiers, malformed catalog rows, and RPC errors", async () => {
    const client = fakeClient(async (name) => {
      if (name === "list_supported_card_products") {
        return { data: [productRow({ benefits: [{ malformed: true }] })], error: null };
      }
      return { data: null, error: { message: "redacted" } };
    });

    await assert.rejects(
      listSupportedCatalogProducts(client),
      (error: unknown) => error instanceof CatalogMatchError && error.code === "LIST_FAILED",
    );
    await assert.rejects(
      confirmCurrentUserCardProduct(client, "invalid", PRODUCT_ID),
      (error: unknown) => error instanceof CatalogMatchError && error.code === "INVALID_INPUT",
    );
    await assert.rejects(
      getCurrentUserCardCatalogStatus(client, CARD_ID),
      (error: unknown) => error instanceof CatalogMatchError && error.code === "STATUS_FAILED",
    );
  });
});
