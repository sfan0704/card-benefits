import { redirect } from "next/navigation";

import {
  createLocalSyntheticIdentityProvider,
  type RuntimeEnvironment,
  type SessionIdentity,
} from "./session-boundary.ts";
import {
  AuthBoundaryError,
  ensureApplicationUser,
  readVerifiedSupabaseIdentity,
} from "./supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "./supabase-server-client.ts";

export async function requirePrivateSession(
  environment: RuntimeEnvironment = process.env,
): Promise<SessionIdentity> {
  if (environment.APP_ENV === "local") {
    return createLocalSyntheticIdentityProvider(environment).requireIdentity();
  }

  const client = await createSupabaseServerClient(environment, false);
  let identity: SessionIdentity;
  try {
    identity = await readVerifiedSupabaseIdentity(client);
  } catch (error) {
    if (error instanceof AuthBoundaryError && error.code === "SESSION_INVALID") redirect("/sign-in");
    throw error;
  }
  await ensureApplicationUser(client);
  return identity;
}
