import type { SupabaseClient } from "@supabase/supabase-js";

import { projectSupabaseSessionClaims, type RuntimeEnvironment, type SessionIdentity } from "./session-boundary.ts";

export type AuthBoundaryErrorCode =
  | "AUTH_START_FAILED"
  | "CALLBACK_EXCHANGE_FAILED"
  | "SESSION_INVALID"
  | "OWNER_PROVISION_FAILED"
  | "SIGN_OUT_FAILED";

export class AuthBoundaryError extends Error {
  readonly code: AuthBoundaryErrorCode;

  constructor(code: AuthBoundaryErrorCode) {
    super(code);
    this.name = "AuthBoundaryError";
    this.code = code;
  }
}

function isInactiveApplicationUserError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; message?: unknown };
  return (
    candidate.code === "42501" &&
    (candidate.message === "Account is not active" || candidate.message === "Account provisioning failed closed")
  );
}

export async function beginGoogleOAuth(
  client: SupabaseClient,
  callbackUrl: string,
  supabaseUrl: string,
): Promise<string> {
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl, skipBrowserRedirect: true },
  });
  if (error || !data.url) throw new AuthBoundaryError("AUTH_START_FAILED");

  const providerRedirect = new URL(data.url);
  const expectedOrigin = new URL(supabaseUrl).origin;
  if (providerRedirect.protocol !== "https:" || providerRedirect.origin !== expectedOrigin) {
    throw new AuthBoundaryError("AUTH_START_FAILED");
  }
  return providerRedirect.toString();
}

export async function readVerifiedSupabaseIdentity(
  client: SupabaseClient,
  environment: RuntimeEnvironment = process.env,
): Promise<SessionIdentity> {
  const { data, error } = await client.auth.getClaims();
  if (error || !data?.claims) throw new AuthBoundaryError("SESSION_INVALID");

  let identity: SessionIdentity;
  try {
    identity = projectSupabaseSessionClaims(
      { iss: data.claims.iss, sub: data.claims.sub },
      environment.APP_ENV === "integration",
    );
  } catch {
    throw new AuthBoundaryError("SESSION_INVALID");
  }

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user || userData.user.id !== identity.subject) {
    throw new AuthBoundaryError("SESSION_INVALID");
  }

  return identity;
}

export async function completeOAuthCallback(client: SupabaseClient, code: string): Promise<SessionIdentity> {
  if (!code.trim()) throw new AuthBoundaryError("CALLBACK_EXCHANGE_FAILED");
  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) throw new AuthBoundaryError("CALLBACK_EXCHANGE_FAILED");
  return readVerifiedSupabaseIdentity(client);
}

export async function beginDisposableTestSession(
  client: SupabaseClient,
  email: string,
  password: string,
): Promise<SessionIdentity> {
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) {
    const signUp = await client.auth.signUp({ email, password });
    if (signUp.error || !signUp.data.session) throw new AuthBoundaryError("AUTH_START_FAILED");
  } else if (!signIn.data.session) {
    throw new AuthBoundaryError("AUTH_START_FAILED");
  }
  return readVerifiedSupabaseIdentity(client);
}

export async function ensureApplicationUser(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.schema("app").rpc("ensure_current_user");
  if (isInactiveApplicationUserError(error)) throw new AuthBoundaryError("SESSION_INVALID");
  if (error || typeof data !== "string") throw new AuthBoundaryError("OWNER_PROVISION_FAILED");
  return data;
}

export async function signOutCurrentSession(client: SupabaseClient): Promise<void> {
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw new AuthBoundaryError("SIGN_OUT_FAILED");
}
