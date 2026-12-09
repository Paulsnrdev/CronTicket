import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// A guest's order link is /orders/<reference>?key=<key>. The key is derived rather than stored, so
// the confirmation email can rebuild it at any time; the order keeps only its hash.
export function orderAccessKey(reference: string, secret: string): string {
  return createHmac("sha256", secret).update(`order-access:${reference}`).digest("base64url");
}

export const hashAccessKey = (key: string) => createHash("sha256").update(key).digest("hex");

export function accessKeyMatches(key: string, storedHash: string): boolean {
  const given = Buffer.from(hashAccessKey(key), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return given.length === stored.length && timingSafeEqual(given, stored);
}

export const orderPath = (reference: string, secret: string) =>
  `/orders/${reference}?key=${orderAccessKey(reference, secret)}`;

export const orderLink = (appUrl: string, reference: string, secret: string) =>
  new URL(orderPath(reference, secret), appUrl).toString();
