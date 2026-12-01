"use server";

import { z } from "zod";

import { getDb } from "@/db";
import { fail, ok, toResult, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { organizerRegistrationSchema } from "./schemas";
import { registerOrganizer } from "./service";

export async function registerOrganizerAction(raw: unknown): Promise<Result<{ slug: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHENTICATED", "Sign in to continue.");

  const parsed = organizerRegistrationSchema.safeParse(raw);
  if (!parsed.success) {
    return fail("VALIDATION_ERROR", "Some fields need attention.", z.flattenError(parsed.error).fieldErrors);
  }

  try {
    const profile = await registerOrganizer(getDb(), user, parsed.data);
    return ok({ slug: profile.slug });
  } catch (error) {
    return toResult(error);
  }
}
