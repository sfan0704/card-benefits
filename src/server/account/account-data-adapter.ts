import type { SupabaseClient } from "@supabase/supabase-js";

export type AccountDataErrorCode = "EXPORT_FAILED" | "DELETION_REQUEST_FAILED";

export class AccountDataError extends Error {
  readonly code: AccountDataErrorCode;

  constructor(code: AccountDataErrorCode) {
    super(code);
    this.name = "AccountDataError";
    this.code = code;
  }
}

export type AccountExport = Readonly<Record<string, unknown>>;

export async function exportCurrentUserData(client: SupabaseClient): Promise<AccountExport> {
  const { data, error } = await client.schema("app").rpc("export_current_user_data");
  if (error || data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new AccountDataError("EXPORT_FAILED");
  }
  return data as AccountExport;
}

export async function requestCurrentUserDeletion(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.schema("app").rpc("request_account_deletion");
  if (error || typeof data !== "string" || Number.isNaN(Date.parse(data))) {
    throw new AccountDataError("DELETION_REQUEST_FAILED");
  }
  return data;
}
