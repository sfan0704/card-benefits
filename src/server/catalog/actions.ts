"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ensureApplicationUser, readVerifiedSupabaseIdentity } from "../auth/supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "../auth/supabase-server-client.ts";
import {
  CatalogMatchError,
  confirmCurrentUserCardProduct,
} from "./catalog-match-adapter.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function formText(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

export async function confirmCatalogCardProduct(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const productId = formText(formData, "cardProductId") ?? "";
  const returnPath = UUID_PATTERN.test(cardId) ? `/cards/${cardId}` : "/cards";

  try {
    const client = await createSupabaseServerClient(process.env, false);
    await readVerifiedSupabaseIdentity(client);
    await ensureApplicationUser(client);
    await confirmCurrentUserCardProduct(client, cardId, productId);
  } catch (error) {
    if (error instanceof CatalogMatchError && error.code === "INVALID_INPUT") {
      redirect(`${returnPath}?error=invalid-catalog-match`);
    }
    redirect(`${returnPath}?error=catalog-match-unavailable`);
  }

  revalidatePath("/cards");
  revalidatePath(returnPath);
  revalidatePath("/use-soon");
  redirect(`${returnPath}?catalog=confirmed`);
}
