import type { CookieOptions } from "@supabase/ssr";

import type { HostedAppEnvironment } from "./hosted-auth-config.ts";

export const AUTH_COOKIE_NAME = "card-benefits-auth";

export const AUTH_NO_STORE_HEADERS = Object.freeze({
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Expires: "0",
  Pragma: "no-cache",
});

export function hardenAuthCookieOptions(
  options: CookieOptions,
  appEnvironment: HostedAppEnvironment,
): CookieOptions {
  const { domain: _discardedDomain, ...safeOptions } = options;
  return {
    ...safeOptions,
    httpOnly: true,
    secure: appEnvironment !== "integration",
    sameSite: "lax",
    path: "/",
  };
}
export function applyNoStoreHeaders(headers: Headers, additional: Readonly<Record<string, string>> = {}): void {
  for (const [name, value] of Object.entries({ ...AUTH_NO_STORE_HEADERS, ...additional })) {
    headers.set(name, value);
  }
}
