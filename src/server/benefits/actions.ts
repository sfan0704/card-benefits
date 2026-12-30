"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { reconfirmCurrentUserUseSoonUsage } from "../use-soon/use-soon-adapter.ts";
import { ensureApplicationUser, readVerifiedSupabaseIdentity } from "../auth/supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "../auth/supabase-server-client.ts";
import {
  ManualBenefitError,
  setCurrentUserBenefitAttentionState,
  setCurrentUserBenefitEnrollment,
  setCurrentUserBenefitTotal,
} from "./manual-benefit-adapter.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function formText(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

export async function reportBenefitUsageTotal(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const benefitPeriodId = formText(formData, "benefitPeriodId") ?? "";
  const requestedReturnPath = formText(formData, "returnTo");
  const returnPath = requestedReturnPath === "/use-soon"
    ? requestedReturnPath
    : UUID_PATTERN.test(cardId) ? `/cards/${cardId}` : "/cards";

  try {
    const client = await createSupabaseServerClient(process.env, false);
    await readVerifiedSupabaseIdentity(client);
    await ensureApplicationUser(client);
    await setCurrentUserBenefitTotal(client, benefitPeriodId, formText(formData, "reportedTotal"));
  } catch (error) {
    if (error instanceof ManualBenefitError && error.code === "INVALID_INPUT") {
      redirect(`${returnPath}?error=invalid-benefit-total`);
    }
    redirect(`${returnPath}?error=benefit-unavailable`);
  }

  revalidatePath(returnPath);
  revalidatePath("/use-soon");
  redirect(`${returnPath}?usage=updated`);
}

export async function reconfirmBenefitUsageReport(formData: FormData): Promise<never> {
  let cardId: string | null;
  try {
    const client = await createSupabaseServerClient(process.env, false);
    await readVerifiedSupabaseIdentity(client);
    await ensureApplicationUser(client);
    cardId = await reconfirmCurrentUserUseSoonUsage(client, {
      periodId: formText(formData, "benefitPeriodId") ?? "",
      reportedAt: formText(formData, "reportedAt"),
      reportedTotal: formText(formData, "reportedTotal"),
    }, new Date());
  } catch {
    redirect("/use-soon?usage=review");
  }

  if (cardId === null) redirect("/use-soon?usage=review");
  revalidatePath(`/cards/${cardId}`);
  revalidatePath("/use-soon");
  redirect("/use-soon?usage=updated");
}

export async function updateBenefitEnrollment(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const benefitPeriodId = formText(formData, "benefitPeriodId") ?? "";
  const returnPath = UUID_PATTERN.test(cardId) ? `/cards/${cardId}` : "/cards";

  try {
    const client = await createSupabaseServerClient(process.env, false);
    await readVerifiedSupabaseIdentity(client);
    await ensureApplicationUser(client);
    await setCurrentUserBenefitEnrollment(client, benefitPeriodId, formText(formData, "enrollmentState"));
  } catch (error) {
    if (error instanceof ManualBenefitError && error.code === "INVALID_INPUT") {
      redirect(`${returnPath}?error=invalid-benefit-state`);
    }
    redirect(`${returnPath}?error=benefit-unavailable`);
  }

  revalidatePath(returnPath);
  revalidatePath("/use-soon");
  redirect(`${returnPath}?enrollment=updated`);
}

export async function updateBenefitAttentionState(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const benefitPeriodId = formText(formData, "benefitPeriodId") ?? "";
  const returnPath = UUID_PATTERN.test(cardId) ? `/cards/${cardId}` : "/cards";

  try {
    const client = await createSupabaseServerClient(process.env, false);
    await readVerifiedSupabaseIdentity(client);
    await ensureApplicationUser(client);
    await setCurrentUserBenefitAttentionState(client, benefitPeriodId, formText(formData, "attentionState"));
  } catch (error) {
    if (error instanceof ManualBenefitError && error.code === "INVALID_INPUT") {
      redirect(`${returnPath}?error=invalid-benefit-state`);
    }
    redirect(`${returnPath}?error=benefit-unavailable`);
  }

  revalidatePath(returnPath);
  revalidatePath("/use-soon");
  redirect(`${returnPath}?benefit=updated`);
}
