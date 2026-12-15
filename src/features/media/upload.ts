// Posts a server-signed form straight to Cloudinary from the browser, reporting progress as a
// whole percentage. fetch can't report upload progress, so this uses XMLHttpRequest.
export type UploadResult = { ok: true; publicId: string; version: number } | { ok: false; message: string };

export function uploadToCloudinary(
  url: string,
  fields: Record<string, string>,
  file: File,
  onProgress: (percent: number) => void,
): Promise<UploadResult> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  form.append("file", file);

  return new Promise((resolve) => {
    const failed = (reason = "") => resolve({ ok: false, message: `The upload didn't go through${reason}. Check your connection and try again.` });
    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.responseType = "json";
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => failed();
    request.ontimeout = () => failed();
    request.onload = () => {
      const body = request.response as { public_id?: unknown; version?: unknown; error?: { message?: unknown } } | null;
      if (request.status >= 200 && request.status < 300 && typeof body?.public_id === "string" && typeof body.version === "number") {
        return resolve({ ok: true, publicId: body.public_id, version: body.version });
      }
      failed(typeof body?.error?.message === "string" ? ` (${body.error.message})` : "");
    };
    request.send(form);
  });
}
