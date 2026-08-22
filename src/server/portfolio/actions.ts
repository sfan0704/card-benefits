"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ensureApplicationUser, readVerifiedSupabaseIdentity } from "../auth/supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "../auth/supabase-server-client.ts";
import {
  addCurrentUserManualCard,
  correctCurrentUserCardDates,
  ManualCardError,
} from "./manual-card-adapter.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function formText(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

export async function correctCardDates(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const path = UUID_PATTERN.test(cardId) ? `/cards/${cardId}` : "/cards";
  try {
    const client = await createSupabaseServerClient(process.env, false);
    await readVerifiedSupabaseIdentity(client);
    await ensureApplicationUser(client);
    await correctCurrentUserCardDates(client, cardId, {
      openedOn: formText(formData, "openedOn"),
      anniversaryMode: formText(formData, "anniversaryMode"),
      anniversaryMonth: formText(formData, "anniversaryMonth"),
      anniversaryDay: formText(formData, "anniversaryDay"),
      lifecycleTimezone: formText(formData, "lifecycleTimezone"),
    });
  } catch (error) {
    if (error instanceof ManualCardError && error.code === "INVALID_INPUT") {
      redirect(`${path}?error=invalid-card-dates`);
    }
    redirect(`${path}?error=card-dates-unavailable`);
  }
  revalidatePath(path);
  revalidatePath("/cards");
  revalidatePath("/use-soon");
  redirect(`${path}?dates=updated`);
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
