"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { getDb } from "@/db";
import { currentOrganizer } from "@/features/organizers/current";
import { fail, ok, toResult, type Result } from "@/lib/result";

import { promoSchema } from "./schemas";
import { createPromoCode, setPromoCodeActive, updatePromoCode } from "./service";

function parsePromo(raw: unknown) {
  const parsed = promoSchema.safeParse(raw);
  return parsed.success
    ? { data: parsed.data }
    : { failure: fail("VALIDATION_ERROR", "Some fields need attention.", z.flattenError(parsed.error).fieldErrors) };
}

export async function createPromoCodeAction(eventId: unknown, raw: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(eventId);
  if (!id.success) return fail("NOT_FOUND", "Event not found.");
  const promo = parsePromo(raw);
  if (promo.failure) return promo.failure;

  try {
    await createPromoCode(getDb(), organizer.organizerId, id.data, promo.data);
    return ok(null);
  } catch (error) {
    return toResult(error);
  }
}

export async function updatePromoCodeAction(promoId: unknown, raw: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(promoId);
  if (!id.success) return fail("NOT_FOUND", "Promo code not found.");
  const promo = parsePromo(raw);
  if (promo.failure) return promo.failure;

  try {
    await updatePromoCode(getDb(), organizer.organizerId, id.data, promo.data);
    return ok(null);
  } catch (error) {
    return toResult(error);
  }
}

export async function setPromoCodeActiveAction(promoId: unknown, active: unknown): Promise<Result<null>> {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) return organizer;
  const id = z.uuid().safeParse(promoId);
  if (!id.success || typeof active !== "boolean") return fail("NOT_FOUND", "Promo code not found.");

  try {
    await setPromoCodeActive(getDb(), organizer.organizerId, id.data, active);
  } catch (error) {
    return toResult(error);
  }
  refresh();
  return ok(null);
}
