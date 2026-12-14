import { createHash } from "node:crypto";

// Cloudinary signed uploads (cloudinary.com/documentation/authentication_signatures): every upload
// field except file, cloud_name, resource_type and api_key is signed, as name=value pairs sorted by
// name and joined with "&", followed directly by the API secret, then SHA-1. A signature is valid
// for an hour from its timestamp.
export function signParams(params: Record<string, string>, apiSecret: string): string {
  const serialized = Object.keys(params)
    .sort()
    .map((name) => `${name}=${params[name]}`)
    .join("&");
  return createHash("sha1").update(serialized + apiSecret).digest("hex");
}

export type CloudinaryConfig = { cloudName: string; apiKey: string; apiSecret: string };

// What the browser posts along with the file. The server chooses every value; the browser only adds
// the file, so it can't write anywhere else or skip the limits. Each upload gets a new public id,
// and overwrite is off: the signature stays valid for an hour, and replaying it must not be able
// to swap different content into an image that's already been approved.
export function signedUpload(config: CloudinaryConfig, upload: { publicId: string; transformation: string }, now: Date) {
  const params = {
    allowed_formats: "jpg,jpeg,png,webp",
    overwrite: "false",
    public_id: upload.publicId,
    timestamp: String(Math.floor(now.getTime() / 1000)),
    // Shrinks oversized images on the way in, so what's stored stays small.
    transformation: upload.transformation,
  };
  return {
    url: `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`,
    fields: { ...params, api_key: config.apiKey, signature: signParams(params, config.apiSecret) },
  };
}

// The stored address of an uploaded image, built from our own public id and the version Cloudinary
// returned.
export function imageUrl(cloudName: string, publicId: string, version: number): string {
  return `https://res.cloudinary.com/${cloudName}/image/upload/v${version}/${publicId}`;
}

// The public id inside an address built by imageUrl, or null for anything else.
export function publicIdFromUrl(cloudName: string, url: string): string | null {
  const match = new RegExp(`^https://res\\.cloudinary\\.com/${cloudName}/image/upload/v\\d+/(.+)$`).exec(url);
  return match?.[1] ?? null;
}

// Deletes an image and purges it from the CDN (Upload API "destroy", signed like an upload).
export async function destroyImage(config: CloudinaryConfig, publicId: string, now: Date): Promise<void> {
  const params = { invalidate: "true", public_id: publicId, timestamp: String(Math.floor(now.getTime() / 1000)) };
  const form = new FormData();
  for (const [name, value] of Object.entries({ ...params, api_key: config.apiKey, signature: signParams(params, config.apiSecret) })) form.append(name, value);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/destroy`, { method: "POST", body: form, signal: AbortSignal.timeout(10_000) });
  const body = (await response.json().catch(() => null)) as { result?: string } | null;
  // "not found" is fine: it's already gone.
  if (!response.ok || (body?.result !== "ok" && body?.result !== "not found")) throw new Error(`Cloudinary destroy failed (${response.status})`);
}

// Private files (identity documents): stored as "authenticated" assets, which Cloudinary serves only
// through a URL signed with the API secret. Originals are kept as uploaded; PDFs are allowed.
export function signedPrivateUpload(config: CloudinaryConfig, publicId: string, now: Date) {
  const params = {
    allowed_formats: "jpg,jpeg,png,webp,pdf",
    overwrite: "false",
    public_id: publicId,
    timestamp: String(Math.floor(now.getTime() / 1000)),
    type: "authenticated",
  };
  return {
    url: `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`,
    fields: { ...params, api_key: config.apiKey, signature: signParams(params, config.apiSecret) },
  };
}

export type PrivateFile = { format: string; pages: number };

// Looks up a private file (Admin API), or null if there's no such file. Confirms an upload the
// browser reported really happened, and reads its format and page count.
export async function findPrivateFile(config: CloudinaryConfig, publicId: string): Promise<PrivateFile | null> {
  const path = publicId.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/resources/image/authenticated/${path}?pages=true`, {
    headers: { authorization: `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64")}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  const body = (await response.json().catch(() => null)) as { format?: unknown; pages?: unknown } | null;
  if (!response.ok || typeof body?.format !== "string") throw new Error(`Cloudinary lookup failed (${response.status})`);
  return { format: body.format, pages: typeof body.pages === "number" && body.pages > 0 ? body.pages : 1 };
}

// A signed delivery URL for a private file with a transformation. It never expires, so it's only
// ever fetched by the server and never sent to a browser.
export function privateFileUrl(config: CloudinaryConfig, publicId: string, transformation: string): string {
  const signature = createHash("sha1")
    .update(`${transformation}/${publicId}${config.apiSecret}`)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .slice(0, 8);
  return `https://res.cloudinary.com/${config.cloudName}/image/authenticated/s--${signature}--/${transformation}/${publicId}`;
}
