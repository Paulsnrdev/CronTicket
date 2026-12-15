import { createHmac, timingSafeEqual } from "node:crypto";

// Proves which embed owns a hold. The site ties a hold to the browser with a cookie, but browsers
// block cookies inside another site's frame, so the embed carries this key in its own URL instead
// (the host page can't read a cross-origin frame's URL). Derived, not stored: nothing to migrate.
export function embedHoldKey(reservationId: string, secret: string): string {
  return createHmac("sha256", secret).update(`embed-hold:${reservationId}`).digest("base64url");
}

export function embedHoldKeyMatches(reservationId: string, key: string, secret: string): boolean {
  const given = Buffer.from(key);
  const expected = Buffer.from(embedHoldKey(reservationId, secret));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
