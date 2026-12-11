"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { currentAdmin } from "./current";
import { suspendSchema } from "./schemas";
import { reactivateUser, setAdmin, suspendUser } from "./users";

async function run(task: (actorId: string) => Promise<void>): Promise<Result<null>> {
  const admin = await currentAdmin();
  if ("ok" in admin) return admin;
  try {
    await task(admin.user.id);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}

const userId = (raw: unknown) => z.uuid().safeParse(raw);

export async function suspendUserAction(rawUserId: unknown, raw: unknown): Promise<Result<null>> {
  const id = userId(rawUserId);
  if (!id.success) return fail("NOT_FOUND", "User not found.");
  const input = suspendSchema.safeParse(raw);
  if (!input.success) return fail("VALIDATION_ERROR", "Say why, for the audit log.", z.flattenError(input.error).fieldErrors);
  return run((actorId) => suspendUser(getDb(), actorId, id.data, input.data.reason));
}

export async function reactivateUserAction(rawUserId: string): Promise<Result<null>> {
  const id = userId(rawUserId);
  if (!id.success) return fail("NOT_FOUND", "User not found.");
  return run((actorId) => reactivateUser(getDb(), actorId, id.data));
}

export async function setAdminAction(rawUserId: string, makeAdmin: boolean): Promise<Result<null>> {
  const id = userId(rawUserId);
  if (!id.success || typeof makeAdmin !== "boolean") return fail("NOT_FOUND", "User not found.");
  return run((actorId) => setAdmin(getDb(), actorId, id.data, makeAdmin));
}
