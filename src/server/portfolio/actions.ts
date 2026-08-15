"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ensureApplicationUser, readVerifiedSupabaseIdentity } from "../auth/supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "../auth/supabase-server-client.ts";
import {
  addCurrentUserManualCard,
  ManualCardError,
} from "./manual-card-adapter.ts";

function formText(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

export async function addManualCard(formData: FormData): Promise<never> {
  const client = await createSupabaseServerClient(process.env, false);
  let cardId: string;

  try {
    await readVerifiedSupabaseIdentity(client);
    await ensureApplicationUser(client);
    cardId = await addCurrentUserManualCard(client, {
      issuerName: formText(formData, "issuerName"),
      productName: formText(formData, "productName"),
      nickname: formText(formData, "nickname"),
      openedOn: formText(formData, "openedOn"),
    });
  } catch (error) {
    if (error instanceof ManualCardError && error.code === "INVALID_INPUT") {
      redirect("/cards?error=invalid-card");
    }
    redirect("/cards?error=card-unavailable");
  }

  revalidatePath("/cards");
  redirect(`/cards/${cardId}?created=true`);
}
