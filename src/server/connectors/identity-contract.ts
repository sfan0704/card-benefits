export type ApprovedConnectorProvider = "akoya" | "plaid" | "mx";

export interface CardIdentityObservation {
  provider: ApprovedConnectorProvider;
  institutionId: string;
  institutionName: string;
  connectionReference: string;
  accountReference: string;
  productName: string;
  displayName: string;
  accountType: "credit_card";
  accountStatus: "open" | "closed" | "unknown";
  consentExpiresAt: string | null;
  observedAt: string;
}

export interface ConnectorSecretReference {
  provider: ApprovedConnectorProvider;
  connectionReference: string;
  vaultSecretId: string;
  rotatedAt: string;
}

type JsonRecord = Record<string, unknown>;

const PROVIDERS: readonly ApprovedConnectorProvider[] = ["akoya", "plaid", "mx"];
const OBSERVATION_KEYS = [
  "provider",
  "institutionId",
  "institutionName",
  "connectionReference",
  "accountReference",
  "productName",
  "displayName",
  "accountType",
  "accountStatus",
  "consentExpiresAt",
  "observedAt",
] as const;
const SECRET_REFERENCE_KEYS = ["provider", "connectionReference", "vaultSecretId", "rotatedAt"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function strictRecord(value: unknown, path: string, allowedKeys: readonly string[]): JsonRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${path} must be an object`);
  const result = value as JsonRecord;
  const unknownKeys = Object.keys(result).filter((key) => !allowedKeys.includes(key));
  if (unknownKeys.length > 0) {
    throw new Error(`${path} contains prohibited or unknown fields: ${unknownKeys.join(", ")}`);
  }
  const missingKeys = allowedKeys.filter((key) => !(key in result));
  if (missingKeys.length > 0) throw new Error(`${path} is missing required fields: ${missingKeys.join(", ")}`);
  return result;
}

function stringValue(value: unknown, path: string, maximumLength = 256): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${path} must be a non-empty string`);
  const normalized = value.trim();
  if (normalized.length > maximumLength) throw new Error(`${path} exceeds its maximum length`);
  return normalized;
}

function instant(value: unknown, path: string): string {
  const result = stringValue(value, path, 64);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(result) || Number.isNaN(Date.parse(result))) {
    throw new Error(`${path} must be a UTC ISO timestamp`);
  }
  return result;
}

function provider(value: unknown, path: string): ApprovedConnectorProvider {
  if (typeof value !== "string" || !PROVIDERS.includes(value as ApprovedConnectorProvider)) {
    throw new Error(`${path} is not an approved connector provider`);
  }
  return value as ApprovedConnectorProvider;
}

export function validateCardIdentityObservation(value: unknown): CardIdentityObservation {
  const observation = strictRecord(value, "card identity observation", OBSERVATION_KEYS);
  const accountType = observation.accountType;
  if (accountType !== "credit_card") throw new Error("Only credit-card identity observations are accepted");
  const accountStatus = observation.accountStatus;
  if (accountStatus !== "open" && accountStatus !== "closed" && accountStatus !== "unknown") {
    throw new Error("card identity observation.accountStatus is invalid");
  }
  const consentExpiresAt = observation.consentExpiresAt;
  if (consentExpiresAt !== null && typeof consentExpiresAt !== "string") {
    throw new Error("card identity observation.consentExpiresAt must be null or a UTC ISO timestamp");
  }

  return {
    provider: provider(observation.provider, "card identity observation.provider"),
    institutionId: stringValue(observation.institutionId, "card identity observation.institutionId"),
    institutionName: stringValue(observation.institutionName, "card identity observation.institutionName"),
    connectionReference: stringValue(observation.connectionReference, "card identity observation.connectionReference"),
    accountReference: stringValue(observation.accountReference, "card identity observation.accountReference"),
    productName: stringValue(observation.productName, "card identity observation.productName"),
    displayName: stringValue(observation.displayName, "card identity observation.displayName"),
    accountType,
    accountStatus,
    consentExpiresAt: consentExpiresAt === null ? null : instant(consentExpiresAt, "card identity observation.consentExpiresAt"),
    observedAt: instant(observation.observedAt, "card identity observation.observedAt"),
  };
}

export function validateConnectorSecretReference(value: unknown): ConnectorSecretReference {
  const reference = strictRecord(value, "connector secret reference", SECRET_REFERENCE_KEYS);
  const vaultSecretId = stringValue(reference.vaultSecretId, "connector secret reference.vaultSecretId", 36);
  if (!UUID.test(vaultSecretId)) throw new Error("connector secret reference.vaultSecretId must be a UUID");

  return {
    provider: provider(reference.provider, "connector secret reference.provider"),
    connectionReference: stringValue(reference.connectionReference, "connector secret reference.connectionReference"),
    vaultSecretId,
    rotatedAt: instant(reference.rotatedAt, "connector secret reference.rotatedAt"),
  };
}
