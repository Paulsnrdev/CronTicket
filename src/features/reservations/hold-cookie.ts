import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";

import { HOLD_MS } from "./service";

// A reservation belongs to the browser that made it: the checkout page and release action only
// act on the id in this httpOnly cookie, so a shared or leaked checkout link opens nothing.
const HOLD_COOKIE = "ct_hold";

export async function readHoldCookie(): Promise<string | null> {
  const value = (await cookies()).get(HOLD_COOKIE)?.value;
  return z.uuid().safeParse(value).success ? (value ?? null) : null;
}

export async function setHoldCookie(reservationId: string) {
  (await cookies()).set(HOLD_COOKIE, reservationId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: HOLD_MS / 1000,
  });
}

export async function clearHoldCookie() {
  (await cookies()).delete(HOLD_COOKIE);
}
