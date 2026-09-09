import { NextResponse } from "next/server";

import { exportCurrentUserData } from "../../../../server/account/account-data-adapter.ts";
import {
  AuthBoundaryError,
  ensureApplicationUser,
  readVerifiedSupabaseIdentity,
} from "../../../../server/auth/supabase-auth-adapter.ts";
import { parseHostedAuthConfig } from "../../../../server/auth/hosted-auth-config.ts";
import { applyNoStoreHeaders } from "../../../../server/auth/session-cookies.ts";
import { createSupabaseServerClient } from "../../../../server/auth/supabase-server-client.ts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function privateHeaders(additional: Readonly<Record<string, string>> = {}): Headers {
  const headers = new Headers(additional);
  applyNoStoreHeaders(headers);
  return headers;
}

export async function GET(): Promise<Response> {
  const client = await createSupabaseServerClient(process.env, false);

  try {
    await readVerifiedSupabaseIdentity(client);
    await ensureApplicationUser(client);
    const exportPayload = await exportCurrentUserData(client);
    const date = new Date().toISOString().slice(0, 10);

    return new Response(`${JSON.stringify(exportPayload, null, 2)}\n`, {
      status: 200,
      headers: privateHeaders({
        "Content-Disposition": `attachment; filename="card-benefits-export-${date}.json"`,
        "Content-Type": "application/json; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      }),
    });
  } catch (error) {
    if (error instanceof AuthBoundaryError && error.code === "SESSION_INVALID") {
      const config = parseHostedAuthConfig(process.env);
      const response = NextResponse.redirect(new URL("/sign-in", config.appOrigin), 303);
      applyNoStoreHeaders(response.headers);
      return response;
    }

    return new Response(JSON.stringify({ error: "account_export_unavailable" }), {
      status: 503,
      headers: privateHeaders({
        "Content-Type": "application/json; charset=utf-8",
        "Retry-After": "60",
        "X-Content-Type-Options": "nosniff",
      }),
    });
  }
}
