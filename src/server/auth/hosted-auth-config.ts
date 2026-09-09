import type { RuntimeEnvironment } from "./session-boundary.ts";

export type HostedAppEnvironment = "integration" | "preview" | "production";

export interface HostedAuthConfig {
  appEnvironment: HostedAppEnvironment;
  appOrigin: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
}

function requireEnvironmentValue(environment: RuntimeEnvironment, name: string): string {
  const value = environment[name]?.trim();
  if (!value) throw new Error(`Hosted authentication requires ${name}`);
  return value;
}

function parseOrigin(value: string, name: string, allowLoopbackHttp = false): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be an absolute URL`);
  }
  const loopbackHttp = allowLoopbackHttp
    && url.protocol === "http:"
    && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  if (url.protocol !== "https:" && !loopbackHttp) throw new Error(`${name} must use HTTPS`);
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(`${name} must not contain credentials, a query, or a fragment`);
  }
  if (url.pathname !== "/") throw new Error(`${name} must be an origin without a path`);
  return url;
}

export function parseHostedAuthConfig(environment: RuntimeEnvironment): HostedAuthConfig {
  const appEnvironment = environment.APP_ENV;
  if (appEnvironment !== "integration" && appEnvironment !== "preview" && appEnvironment !== "production") {
    throw new Error("Hosted authentication requires APP_ENV=integration, preview, or production");
  }

  const integration = appEnvironment === "integration";
  if (integration && (
    environment.ALLOW_LOCAL_FULL_STACK_AUTH !== "true"
    || environment.VERCEL
    || environment.NODE_ENV === "production"
  )) throw new Error("Integration authentication is allowed only in an explicit local development runtime");

  const appOrigin = parseOrigin(requireEnvironmentValue(environment, "APP_ORIGIN"), "APP_ORIGIN", integration).origin;
  const supabaseUrl = parseOrigin(
    requireEnvironmentValue(environment, "SUPABASE_URL"),
    "SUPABASE_URL",
    integration,
  ).origin;
  const supabasePublishableKey = requireEnvironmentValue(environment, "SUPABASE_PUBLISHABLE_KEY");

  if (!supabasePublishableKey.startsWith("sb_publishable_") && !(integration && supabasePublishableKey.startsWith("eyJ"))) {
    throw new Error("SUPABASE_PUBLISHABLE_KEY must use a Supabase publishable key");
  }

  return { appEnvironment, appOrigin, supabaseUrl, supabasePublishableKey };
}
