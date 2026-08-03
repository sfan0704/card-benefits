import { createServerClient } from "@supabase/ssr";
import type { CookieOptions } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { parseHostedAuthConfig } from "./server/auth/hosted-auth-config.ts";
import { readVerifiedSupabaseIdentity } from "./server/auth/supabase-auth-adapter.ts";
import {
  applyNoStoreHeaders,
  AUTH_COOKIE_NAME,
  hardenAuthCookieOptions,
} from "./server/auth/session-cookies.ts";

const PROTECTED_PREFIXES = ["/use-soon", "/cards", "/best-card", "/reminders", "/settings"];

interface PendingCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function proxy(request: NextRequest) {
  if (process.env.APP_ENV === "local") return NextResponse.next({ request });

  const config = parseHostedAuthConfig(process.env);
  const incomingAuthCookieNames = request.cookies
    .getAll()
    .map(({ name }) => name)
    .filter((name) => name === AUTH_COOKIE_NAME || name.startsWith(`${AUTH_COOKIE_NAME}.`));
  const pendingCookies = new Map<string, PendingCookie>();
  const pendingHeaders: Record<string, string> = {};

  const client = createServerClient(config.supabaseUrl, config.supabasePublishableKey, {
    cookieOptions: { name: AUTH_COOKIE_NAME },
    cookies: {
      encode: "tokens-only",
      getAll() {
        return request.cookies.getAll().map(({ name, value }) => ({ name, value }));
      },
      setAll(cookiesToSet, headers) {
        for (const cookie of cookiesToSet) pendingCookies.set(cookie.name, cookie);
        Object.assign(pendingHeaders, headers);
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
      },
    },
  });

  let signedIn = false;
  try {
    await readVerifiedSupabaseIdentity(client);
    signedIn = true;
  } catch {
    signedIn = false;
  }
  const pathname = request.nextUrl.pathname;

  let response: NextResponse;
  if (isProtectedPath(pathname) && !signedIn) {
    response = NextResponse.redirect(new URL("/sign-in", config.appOrigin));
  } else if (pathname === "/sign-in" && signedIn) {
    response = NextResponse.redirect(new URL("/use-soon", config.appOrigin));
  } else {
    response = NextResponse.next({ request });
  }

  for (const { name, value, options } of pendingCookies.values()) {
    response.cookies.set(name, value, hardenAuthCookieOptions(options, config.appEnvironment));
  }
  if (!signedIn) {
    for (const name of incomingAuthCookieNames) {
      response.cookies.set(
        name,
        "",
        hardenAuthCookieOptions({ expires: new Date(0), maxAge: 0 }, config.appEnvironment),
      );
    }
  }
  applyNoStoreHeaders(response.headers, pendingHeaders);
  return response;
}

export const config = {
  matcher: [
    "/use-soon/:path*",
    "/cards/:path*",
    "/best-card/:path*",
    "/reminders/:path*",
    "/settings/:path*",
    "/sign-in",
  ],
};
