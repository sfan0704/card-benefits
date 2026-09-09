import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  validateCardIdentityObservation,
  validateConnectorSecretReference,
} from "../../src/server/connectors/identity-contract.ts";

const validObservation = {
  provider: "akoya",
  institutionId: "synthetic-institution",
  institutionName: "Synthetic Institution",
  connectionReference: "connection-synthetic-1",
  accountReference: "account-synthetic-1",
  productName: "Synthetic Rewards Product",
  displayName: "Synthetic Rewards Card",
  accountType: "credit_card",
  accountStatus: "open",
  consentExpiresAt: "2027-08-02T00:00:00.000Z",
  observedAt: "2026-08-02T12:00:00.000Z",
};

describe("connector identity-only contract", () => {
  it("accepts only the minimal normalized identity observation", () => {
    assert.deepEqual(validateCardIdentityObservation(validObservation), validObservation);
  });

  it("rejects balances, transactions, payments, rewards activity, and masked card digits", () => {
    for (const prohibitedField of [
      "balances",
      "transactions",
      "payments",
      "rewardsActivity",
      "mask",
      "lastFour",
      "accountNumberDisplay",
      "currentBalance",
      "creditLine",
      "available",
      "current",
      "limit",
      "iso_currency_code",
      "unofficial_currency_code",
      "account_number_display",
      "account_number",
      "available_balance",
      "available_credit",
      "credit_limit",
      "current_reward_level",
      "credit_card_product_guid",
    ]) {
      assert.throws(
        () => validateCardIdentityObservation({ ...validObservation, [prohibitedField]: "prohibited" }),
        new RegExp(`prohibited or unknown fields: ${prohibitedField}`),
      );
    }
  });

  it("rejects non-credit accounts and incomplete observations", () => {
    assert.throws(
      () => validateCardIdentityObservation({ ...validObservation, accountType: "checking" }),
      /Only credit-card identity observations/,
    );
    const { accountReference: _missing, ...incomplete } = validObservation;
    assert.throws(() => validateCardIdentityObservation(incomplete), /missing required fields: accountReference/);
  });

  it("rejects providers outside the reviewed candidate set", () => {
    assert.throws(
      () => validateCardIdentityObservation({ ...validObservation, provider: "screen_scraper" }),
      /not a reviewed connector candidate/,
    );
  });

  it("keeps token text outside the connector record and accepts only a Vault reference", () => {
    const reference = {
      provider: "akoya",
      connectionReference: "connection-synthetic-1",
      vaultSecretId: "d9428888-122b-4f72-b5b1-2a457a781f1d",
      rotatedAt: "2026-08-02T12:00:00.000Z",
    };

    assert.deepEqual(validateConnectorSecretReference(reference), reference);
    assert.throws(
      () => validateConnectorSecretReference({ ...reference, accessToken: "never-store-token-text" }),
      /prohibited or unknown fields: accessToken/,
    );
  });

  it("requires normalized UTC timestamps", () => {
    assert.throws(
      () => validateCardIdentityObservation({ ...validObservation, observedAt: "2026-08-02T08:00:00-04:00" }),
      /UTC ISO timestamp/,
    );
  });
});
