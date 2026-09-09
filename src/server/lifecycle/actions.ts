"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ensureApplicationUser, readVerifiedSupabaseIdentity } from "../auth/supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "../auth/supabase-server-client.ts";
import {
  correctCurrentUserWelcomeOfferTerms,
  createCurrentUserWelcomeOffer,
  setCurrentUserWelcomeOfferState,
  setCurrentUserWelcomeOfferTotal,
  WelcomeOfferError,
} from "./welcome-offer-adapter.ts";
import {
  AnnualReviewError,
  recordCurrentUserAnnualReview,
} from "./annual-review-adapter.ts";
import {
  closeCurrentUserCardInTracker,
  LifecycleOutcomeError,
  recordCurrentUserRetentionOffer,
} from "./lifecycle-outcome-adapter.ts";
import {
  downgradeCurrentUserCardInTracker,
  ProductChangeError,
} from "./product-change-adapter.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function formText(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

function returnPath(cardId: string): string {
  return UUID_PATTERN.test(cardId) ? `/cards/${cardId}` : "/cards";
}

function rawTerms(formData: FormData) {
  return {
    startsOn: formText(formData, "startsOn"),
    deadline: formText(formData, "deadline"),
    spendTarget: formText(formData, "spendTarget"),
    rewardAmount: formText(formData, "rewardAmount"),
    rewardUnit: formText(formData, "rewardUnit"),
    timezone: formText(formData, "timezone"),
  };
}

async function authenticatedClient() {
  const client = await createSupabaseServerClient(process.env, false);
  await readVerifiedSupabaseIdentity(client);
  await ensureApplicationUser(client);
  return client;
}

export async function recordAnnualReview(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const path = returnPath(cardId);
  try {
    await recordCurrentUserAnnualReview(await authenticatedClient(), cardId, {
      reviewOn: formText(formData, "reviewOn"),
      expectedRecurringValue: formText(formData, "expectedRecurringValue"),
      realizedRecurringValue: formText(formData, "realizedRecurringValue"),
      firstYearOnlyValue: formText(formData, "firstYearOnlyValue"),
      oneTimeCurrentYearValue: formText(formData, "oneTimeCurrentYearValue"),
      pointsReviewed: formData.get("pointsReviewed"),
      certificatesReviewed: formData.get("certificatesReviewed"),
      benefitsReviewed: formData.get("benefitsReviewed"),
      subscriptionsReviewed: formData.get("subscriptionsReviewed"),
      note: formText(formData, "note"),
    });
  } catch (error) {
    if (error instanceof AnnualReviewError && error.code === "INVALID_INPUT") {
      redirect(`${path}?error=invalid-annual-review`);
    }
    redirect(`${path}?error=annual-review-unavailable`);
  }
  revalidatePath(path);
  revalidatePath("/cards");
  revalidatePath("/use-soon");
  revalidatePath("/reminders");
  redirect(`${path}?annual-review=recorded`);
}

export async function recordRetentionOffer(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const path = returnPath(cardId);
  try {
    await recordCurrentUserRetentionOffer(await authenticatedClient(), cardId, {
      offeredOn: formText(formData, "offeredOn"),
      expiresOn: formText(formData, "expiresOn"),
      estimatedValue: formText(formData, "estimatedValue"),
      offerSummary: formText(formData, "offerSummary"),
    });
  } catch (error) {
    if (error instanceof LifecycleOutcomeError && error.code === "INVALID_INPUT") {
      redirect(`${path}?error=invalid-retention-offer`);
    }
    redirect(`${path}?error=lifecycle-outcome-unavailable`);
  }
  revalidatePath(path);
  revalidatePath("/cards");
  redirect(`${path}?retention=recorded`);
}

export async function closeCardInTracker(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const path = returnPath(cardId);
  try {
    await closeCurrentUserCardInTracker(await authenticatedClient(), cardId, {
      closedOn: formText(formData, "closedOn"),
      confirmation: formText(formData, "confirmation"),
    });
  } catch (error) {
    if (error instanceof LifecycleOutcomeError && error.code === "INVALID_INPUT") {
      redirect(`${path}?error=invalid-tracker-closure`);
    }
    redirect(`${path}?error=tracker-closure-blocked`);
  }
  revalidatePath(path);
  revalidatePath("/cards");
  revalidatePath("/use-soon");
  revalidatePath("/reminders");
  redirect(`${path}?lifecycle=closed`);
}

export async function downgradeCardInTracker(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const path = returnPath(cardId);
  let successorId: string;
  try {
    successorId = await downgradeCurrentUserCardInTracker(await authenticatedClient(), cardId, {
      targetCardProductId: formText(formData, "targetCardProductId"),
      changedOn: formText(formData, "changedOn"),
      confirmation: formText(formData, "confirmation"),
    });
  } catch (error) {
    if (error instanceof ProductChangeError && error.code === "INVALID_INPUT") {
      redirect(`${path}?error=invalid-tracker-downgrade`);
    }
    redirect(`${path}?error=tracker-downgrade-blocked`);
  }
  revalidatePath(path);
  revalidatePath(`/cards/${successorId}`);
  revalidatePath("/cards");
  revalidatePath("/use-soon");
  revalidatePath("/reminders");
  redirect(`/cards/${successorId}?lifecycle=downgraded`);
}

export async function createWelcomeOffer(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const path = returnPath(cardId);
  try {
    await createCurrentUserWelcomeOffer(await authenticatedClient(), cardId, rawTerms(formData));
  } catch (error) {
    if (error instanceof WelcomeOfferError && error.code === "INVALID_INPUT") {
      redirect(`${path}?error=invalid-welcome-offer`);
    }
    redirect(`${path}?error=welcome-offer-unavailable`);
  }
  revalidatePath(path);
  revalidatePath("/use-soon");
  redirect(`${path}?welcome=created`);
}

export async function correctWelcomeOfferTerms(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const path = returnPath(cardId);
  try {
    await correctCurrentUserWelcomeOfferTerms(
      await authenticatedClient(),
      formText(formData, "welcomeOfferId") ?? "",
      rawTerms(formData),
    );
  } catch (error) {
    if (error instanceof WelcomeOfferError && error.code === "INVALID_INPUT") {
      redirect(`${path}?error=invalid-welcome-offer`);
    }
    redirect(`${path}?error=welcome-offer-unavailable`);
  }
  revalidatePath(path);
  revalidatePath("/use-soon");
  redirect(`${path}?welcome=terms-corrected`);
}

export async function reportWelcomeOfferTotal(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const path = returnPath(cardId);
  try {
    await setCurrentUserWelcomeOfferTotal(
      await authenticatedClient(),
      formText(formData, "welcomeOfferId") ?? "",
      formText(formData, "reportedTotal"),
    );
  } catch (error) {
    if (error instanceof WelcomeOfferError && error.code === "INVALID_INPUT") {
      redirect(`${path}?error=invalid-welcome-total`);
    }
    redirect(`${path}?error=welcome-offer-unavailable`);
  }
  revalidatePath(path);
  revalidatePath("/use-soon");
  redirect(`${path}?welcome=updated`);
}

export async function updateWelcomeOfferState(formData: FormData): Promise<never> {
  const cardId = formText(formData, "cardId") ?? "";
  const path = returnPath(cardId);
  try {
    await setCurrentUserWelcomeOfferState(
      await authenticatedClient(),
      formText(formData, "welcomeOfferId") ?? "",
      formText(formData, "welcomeState"),
    );
  } catch (error) {
    if (error instanceof WelcomeOfferError && error.code === "INVALID_INPUT") {
      redirect(`${path}?error=invalid-welcome-state`);
    }
    redirect(`${path}?error=welcome-offer-unavailable`);
  }
  revalidatePath(path);
  revalidatePath("/use-soon");
  redirect(`${path}?welcome=updated`);
}
