"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { cloudinaryConfig } from "@/features/media/config";
import { findPrivateFile } from "@/lib/cloudinary";
import { fail, ok, toResult, type Result } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { currentOrganizer } from "./current";
import { documentKindSchema, organizerRegistrationSchema, verificationSubmitSchema } from "./schemas";
import { registerOrganizer } from "./service";
import { startDocumentUpload, submitVerification } from "./verification";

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

export async function startDocumentUploadAction(rawKind: unknown): Promise<Result<{ url: string; fields: Record<string, string> }>> {
  const kind = documentKindSchema.safeParse(rawKind);
  if (!kind.success) return fail("NOT_FOUND", "Document not found.");
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const config = cloudinaryConfig();
  if (!config) return fail("UPSTREAM", "Document uploads aren't set up yet.");
  try {
    return ok(await startDocumentUpload(getDb(), config, organizer.organizerId, kind.data, new Date()));
  } catch (error) {
    return toResult(error);
  }
}

export async function submitVerificationAction(raw: unknown): Promise<Result<null>> {
  const documents = verificationSubmitSchema.safeParse(raw);
  if (!documents.success) return fail("VALIDATION_ERROR", documents.error.issues[0]?.message ?? "Check your documents.");
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const config = cloudinaryConfig();
  if (!config) return fail("UPSTREAM", "Document uploads aren't set up yet.");
  try {
    await submitVerification(getDb(), { findFile: (publicId) => findPrivateFile(config, publicId) }, { userId: organizer.user.id, organizerId: organizer.organizerId }, documents.data);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}
