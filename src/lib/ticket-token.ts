import { createHmac, timingSafeEqual } from "node:crypto";

// The text inside a ticket's QR code: CT1.<ticket id + token version>.<HMAC, first 16 bytes>.
// Signed rather than stored, so it can be redrawn anywhere (page, PDF, email) and a database leak
// can't be used to forge tickets. Bumping a ticket's token version voids every earlier QR.
// "CT1" names the format, so the secret or layout can change later without breaking old tickets.
const PREFIX = "CT1";

const sign = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest().subarray(0, 16);

export function signTicketToken(ticketId: string, tokenVersion: number, secret: string): string {
  const data = Buffer.alloc(20);
  Buffer.from(ticketId.replaceAll("-", ""), "hex").copy(data);
  data.writeUInt32BE(tokenVersion, 16);
  const body = `${PREFIX}.${data.toString("base64url")}`;
  return `${body}.${sign(body, secret).toString("base64url")}`;
}

// The ticket a token names, or null if it isn't one of ours or was tampered with. The caller still
// has to check the version against the ticket row.
export function verifyTicketToken(token: string, secret: string): { ticketId: string; tokenVersion: number } | null {
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== PREFIX) return null;

  const data = Buffer.from(parts[1], "base64url");
  const signature = Buffer.from(parts[2], "base64url");
  const expected = sign(`${PREFIX}.${parts[1]}`, secret);
  if (data.length !== 20 || signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;

  const hex = data.subarray(0, 16).toString("hex");
  const ticketId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return { ticketId, tokenVersion: data.readUInt32BE(16) };
}
