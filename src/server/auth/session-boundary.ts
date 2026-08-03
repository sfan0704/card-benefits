export interface SessionIdentity {
  issuer: string;
  subject: string;
  authenticationMethod: "auth0" | "local_synthetic";
}

export interface SessionIdentityProvider {
  requireIdentity(): Promise<SessionIdentity>;
}

export type RuntimeEnvironment = Readonly<Record<string, string | undefined>>;

const LOCAL_ISSUER = "urn:card-benefits:local-development";
const LOCAL_SUBJECT_PATTERN = /^local\|[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

export function createLocalSyntheticIdentityProvider(environment: RuntimeEnvironment): SessionIdentityProvider {
  if (environment.APP_ENV !== "local") {
    throw new Error("Synthetic identity is allowed only when APP_ENV=local");
  }
  if (environment.ALLOW_LOCAL_SYNTHETIC_AUTH !== "true") {
    throw new Error("Synthetic identity requires an explicit local opt-in");
  }
  if (environment.VERCEL || environment.CI === "true" || environment.NODE_ENV === "production") {
    throw new Error("Synthetic identity is forbidden in deployed, CI, and production environments");
  }

  const subject = environment.LOCAL_SYNTHETIC_SUBJECT ?? "local|developer";
  if (!LOCAL_SUBJECT_PATTERN.test(subject)) {
    throw new Error("LOCAL_SYNTHETIC_SUBJECT must be a non-identifying local subject");
  }

  const identity: SessionIdentity = {
    issuer: LOCAL_ISSUER,
    subject,
    authenticationMethod: "local_synthetic",
  };

  return {
    async requireIdentity(): Promise<SessionIdentity> {
      return { ...identity };
    },
  };
}

export interface Auth0SessionClaims {
  iss: string;
  sub: string;
}

export function projectAuth0SessionClaims(claims: Auth0SessionClaims): SessionIdentity {
  if (!claims.iss.trim() || !claims.sub.trim()) throw new Error("Authenticated session is missing issuer or subject");
  let issuer: URL;
  try {
    issuer = new URL(claims.iss);
  } catch {
    throw new Error("Authenticated session issuer must be an absolute URL");
  }
  if (issuer.protocol !== "https:") throw new Error("Authenticated session issuer must use HTTPS");

  return {
    issuer: claims.iss,
    subject: claims.sub,
    authenticationMethod: "auth0",
  };
}
