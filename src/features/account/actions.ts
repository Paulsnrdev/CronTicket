"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { fail, ok, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { preferencesSchema, profileSchema } from "./schemas";
import { updatePreferences, updateProfile } from "./service";

export type ProfileFormState = { result: Result<null>; name: string; phone: string } | null;

export async function updateProfileAction(_previous: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const name = String(formData.get("name") ?? "");
  const phone = String(formData.get("phone") ?? "");
  const user = await getCurrentUser();
  if (!user) return { result: fail("UNAUTHENTICATED", "Sign in to change your details."), name, phone };

  const parsed = profileSchema.safeParse({ name, phone });
  if (!parsed.success) {
    return { result: fail("VALIDATION_ERROR", "Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors), name, phone };
  }
  await updateProfile(getDb(), user.id, parsed.data);
  refresh();
  return { result: ok(null), name: parsed.data.name, phone: parsed.data.phone ?? "" };
}

export type PreferencesFormState = { result: Result<null> } | null;

export async function updatePreferencesAction(_previous: PreferencesFormState, formData: FormData): Promise<PreferencesFormState> {
  const user = await getCurrentUser();
  if (!user) return { result: fail("UNAUTHENTICATED", "Sign in to change your preferences.") };

  // An unticked checkbox isn't sent at all.
  const parsed = preferencesSchema.safeParse({
    reminders: formData.get("reminders") === "on",
    marketing: formData.get("marketing") === "on",
    inApp: formData.get("inApp") === "on",
  });
  if (!parsed.success) return { result: fail("VALIDATION_ERROR", "Those preferences weren't valid.") };

  await updatePreferences(getDb(), user.id, parsed.data);
  refresh();
  return { result: ok(null) };
}
