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
// the file, so it can't write anywhere else or skip the limits.
export function signedUpload(config: CloudinaryConfig, upload: { publicId: string; transformation: string }, now: Date) {
  const params = {
    allowed_formats: "jpg,jpeg,png,webp",
    invalidate: "true",
    overwrite: "true",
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
// returned. The version changes on every upload, so caches never show an old image.
export function imageUrl(cloudName: string, publicId: string, version: number): string {
  return `https://res.cloudinary.com/${cloudName}/image/upload/v${version}/${publicId}`;
}
