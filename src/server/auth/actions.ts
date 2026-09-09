"use server";

import { redirect } from "next/navigation";

import { parseHostedAuthConfig } from "./hosted-auth-config.ts";
import { beginDisposableTestSession, beginGoogleOAuth, ensureApplicationUser, signOutCurrentSession } from "./supabase-auth-adapter.ts";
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

export async function startDisposableTestSignIn(formData: FormData): Promise<never> {
  let config;
  try {
    config = parseHostedAuthConfig(process.env);
  } catch {
    redirect("/sign-in?error=unavailable");
  }
  if (config.appEnvironment !== "integration") redirect("/sign-in?error=unavailable");

  const persona = formData.get("persona");
  if (persona !== "alex" && persona !== "blake") redirect("/sign-in?error=unavailable");
  const password = process.env.FULL_STACK_TEST_PASSWORD;
  if (!password || password.length < 16) redirect("/sign-in?error=unavailable");

  try {
    const client = await createSupabaseServerClient(process.env);
    await beginDisposableTestSession(client, `${persona}@card-benefits.test`, password);
    await ensureApplicationUser(client);
  } catch {
    redirect("/sign-in?error=unavailable");
  }
  redirect("/use-soon");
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
