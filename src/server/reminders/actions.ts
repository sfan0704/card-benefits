"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ensureApplicationUser, readVerifiedSupabaseIdentity } from "../auth/supabase-auth-adapter.ts";
import { createSupabaseServerClient } from "../auth/supabase-server-client.ts";
import {
  configureCurrentUserReminder,
  ReminderError,
  retryCurrentUserInAppReminder,
  setCurrentUserReminderState,
} from "./reminder-adapter.ts";

function formText(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

async function authenticatedClient() {
  const client = await createSupabaseServerClient(process.env, false);
  await readVerifiedSupabaseIdentity(client);
  await ensureApplicationUser(client);
  return client;
}

function reminderErrorPath(error: unknown, invalidCode: string, unavailableCode: string): string {
  return error instanceof ReminderError && error.code === "INVALID_INPUT"
    ? `/reminders?error=${invalidCode}`
    : `/reminders?error=${unavailableCode}`;
}

export async function configureReminder(formData: FormData): Promise<never> {
  try {
    await configureCurrentUserReminder(
      await authenticatedClient(),
      formText(formData, "reminderId") ?? "",
      { leadDays: formText(formData, "leadDays"), enabled: formData.has("enabled") },
    );
  } catch (error) {
    redirect(reminderErrorPath(error, "invalid-reminder-config", "reminder-update-unavailable"));
  }
  revalidatePath("/reminders");
  revalidatePath("/use-soon");
  redirect("/reminders?reminder=configured");
}

export async function updateReminderState(formData: FormData): Promise<never> {
  try {
    await setCurrentUserReminderState(
      await authenticatedClient(),
      formText(formData, "reminderId") ?? "",
      {
        state: formText(formData, "reminderState"),
        snoozedUntil: formText(formData, "snoozedUntil"),
      },
    );
  } catch (error) {
    redirect(reminderErrorPath(error, "invalid-reminder-state", "reminder-update-unavailable"));
  }
  revalidatePath("/reminders");
  revalidatePath("/use-soon");
  redirect("/reminders?reminder=updated");
}

export async function retryReminderDelivery(formData: FormData): Promise<never> {
  try {
    await retryCurrentUserInAppReminder(
      await authenticatedClient(),
      formText(formData, "reminderId") ?? "",
    );
  } catch (error) {
    redirect(reminderErrorPath(error, "invalid-reminder-retry", "reminder-update-unavailable"));
  }
  revalidatePath("/reminders");
  redirect("/reminders?reminder=retried");
}
