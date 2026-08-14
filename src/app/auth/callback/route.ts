import { NextResponse } from "next/server";

import { parseHostedAuthConfig } from "../../../server/auth/hosted-auth-config.ts";
import { applyNoStoreHeaders } from "../../../server/auth/session-cookies.ts";
import { completeOAuthCallback } from "../../../server/auth/supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "../../../server/auth/supabase-server-client.ts";

export async function GET(request: Request) {
  const config = parseHostedAuthConfig(process.env);
  const code = new URL(request.url).searchParams.get("code") ?? "";
  const client = await createSupabaseServerClient(process.env);

  let destination = `${config.appOrigin}/use-soon`;
  try {
    await completeOAuthCallback(client, code);
  } catch {
    destination = `${config.appOrigin}/sign-in?error=callback`;
  }

  const response = NextResponse.redirect(destination, 303);
  applyNoStoreHeaders(response.headers);
  return response;
}
