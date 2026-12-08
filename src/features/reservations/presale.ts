import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (code: string, salt: Buffer, length: number) => Promise<Buffer>;

// Presale codes are shared words an organizer hands out ("EARLYBIRD"), so they are matched
// case-insensitively and hashed slowly: a leaked database shouldn't hand them out too.
const normalize = (code: string) => code.trim().toUpperCase();

export async function hashPresaleCode(code: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(normalize(code), salt, 32);
  return `scrypt:${salt.toString("base64url")}:${key.toString("base64url")}`;
}

export async function presaleCodeMatches(code: string, hash: string): Promise<boolean> {
  const [scheme, salt, expected] = hash.split(":");
  if (scheme !== "scrypt" || !salt || !expected) return false;
  const key = await scryptAsync(normalize(code), Buffer.from(salt, "base64url"), 32);
  const want = Buffer.from(expected, "base64url");
  return key.length === want.length && timingSafeEqual(key, want);
}
