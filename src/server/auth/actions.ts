"use server";

import { redirect } from "next/navigation";

import { parseHostedAuthConfig } from "./hosted-auth-config.ts";
import { beginGoogleOAuth, signOutCurrentSession } from "./supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "./supabase-server-client.ts";

export async function startGoogleSignIn(): Promise<never> {
  const config = parseHostedAuthConfig(process.env);
  const client = await createSupabaseServerClient(process.env);

  let providerUrl: string;
  try {
    providerUrl = await beginGoogleOAuth(
      client,
      `${config.appOrigin}/auth/callback`,
      config.supabaseUrl,
    );
  } catch {
    redirect("/sign-in?error=unavailable");
  }
  redirect(providerUrl);
}
export async function signOut(): Promise<never> {
  const client = await createSupabaseServerClient(process.env);
  try {
    await signOutCurrentSession(client);
  } catch {
    redirect("/settings?error=sign-out");
  }
  redirect("/sign-in?signed_out=true");
}
