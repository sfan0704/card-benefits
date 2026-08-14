import {
  createLocalSyntheticIdentityProvider,
  type RuntimeEnvironment,
  type SessionIdentity,
} from "./session-boundary.ts";

export async function requirePrivateSession(
  environment: RuntimeEnvironment = process.env,
): Promise<SessionIdentity> {
  if (environment.APP_ENV === "local") {
    return createLocalSyntheticIdentityProvider(environment).requireIdentity();
  }

  throw new Error(
    "Private authentication is not configured. Deployed environments must use the reviewed Supabase Auth server adapter.",
  );
}
