"use server";

import { redirect } from "next/navigation";

import { ensureApplicationUser, readVerifiedSupabaseIdentity } from "../auth/supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "../auth/supabase-server-client.ts";
import { requestCurrentUserDeletion } from "./account-data-adapter.ts";

export async function requestAccountDeletion(formData: FormData): Promise<never> {
  if (formData.get("confirmation") !== "DELETE") {
    redirect("/settings?error=deletion-confirmation");
  }

  const client = await createSupabaseServerClient(process.env, false);
  try {
    await readVerifiedSupabaseIdentity(client);
    await ensureApplicationUser(client);
    await requestCurrentUserDeletion(client);
  } catch {
    redirect("/settings?error=deletion-request");
  }

  redirect("/settings?deletion=requested");
}
