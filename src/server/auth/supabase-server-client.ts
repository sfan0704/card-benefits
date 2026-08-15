import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { parseHostedAuthConfig } from "./hosted-auth-config.ts";
import { AUTH_COOKIE_NAME, hardenAuthCookieOptions } from "./session-cookies.ts";
import type { RuntimeEnvironment } from "./session-boundary.ts";

export async function createSupabaseServerClient(
  environment: RuntimeEnvironment = process.env,
  canWriteCookies = true,
) {
  const config = parseHostedAuthConfig(environment);
  const cookieStore = await cookies();

  return createServerClient(config.supabaseUrl, config.supabasePublishableKey, {
    cookieOptions: { name: AUTH_COOKIE_NAME },
    cookies: {
      encode: "tokens-only",
      getAll() {
        return cookieStore.getAll().map(({ name, value }) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        if (!canWriteCookies) return;
        for (const { name, value, options } of cookiesToSet) {
          cookieStore.set(name, value, hardenAuthCookieOptions(options, config.appEnvironment));
        }
      },
    },
  });
}
