"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { removeImageAction, saveUploadAction, startUploadAction } from "../actions";
import type { ImageKind } from "../service";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
// Cloudinary's limit for an image on the free plan.
const MAX_BYTES = 10 * 1024 * 1024;

type Props = {
  kind: ImageKind;
  // The event, for a banner; null for the organizer's logo.
  eventId: string | null;
  currentUrl: string | null;
  label: string;
  hint: string;
};

// Picks an image and uploads it straight to Cloudinary with fields the server signed, then tells
// the server it's there. The file never passes through our servers.
export function ImageUpload({ kind, eventId, currentUrl, label, hint }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"uploading" | "removing" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (!TYPES.includes(file.type)) return setError("Use a JPG, PNG or WebP image.");
    if (file.size > MAX_BYTES) return setError("That image is over 10 MB. Use a smaller one.");

    setBusy("uploading");
    try {
      const signed = await startUploadAction(kind, eventId);
      if (!signed.ok) return setError(signed.error.message);

      const form = new FormData();
      for (const [name, value] of Object.entries(signed.data.fields)) form.append(name, value);
      form.append("file", file);
      const response = await fetch(signed.data.url, { method: "POST", body: form }).catch(() => null);
      const body: unknown = await response?.json().catch(() => null);
      const result = body as { public_id?: unknown; version?: unknown; error?: { message?: unknown } } | null;
      if (!response?.ok || typeof result?.public_id !== "string" || typeof result.version !== "number") {
        const reason = typeof result?.error?.message === "string" ? ` (${result.error.message})` : "";
        return setError(`The upload didn't go through${reason}. Check your connection and try again.`);
      }

      const saved = await saveUploadAction(kind, eventId, { publicId: result.public_id, version: result.version });
      if (!saved.ok) return setError(saved.error.message);
      toast.success(`${label} updated.`);
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setError(null);
    setBusy("removing");
    const result = await removeImageAction(kind, eventId);
    setBusy(null);
    if (!result.ok) return setError(result.error.message);
    toast.success(`${label} removed.`);
  }

  return (
    <div className="flex flex-col gap-3">
      <FormAlert message={error} />
      <div className={cn("relative overflow-hidden bg-muted", kind === "banner" ? "aspect-video w-full max-w-xl rounded-xl" : "size-24 rounded-full")}>
        {currentUrl ? (
          <Image src={currentUrl} alt={`Current ${label.toLowerCase()}`} fill sizes={kind === "banner" ? "(min-width: 640px) 576px, 100vw" : "96px"} className="object-cover" />
        ) : (
          <span className="flex h-full items-center justify-center p-2 text-center text-sm text-muted-foreground">No {label.toLowerCase()} yet</span>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{hint}</p>
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept={TYPES.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        <Button type="button" size="sm" disabled={busy !== null} onClick={() => input.current?.click()}>
          {busy === "uploading" ? "Uploading…" : currentUrl ? `Replace ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}
        </Button>
        {currentUrl && (
          <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => void remove()}>
            {busy === "removing" ? "Removing…" : "Remove"}
          </Button>
        )}
      </div>
    </div>
  );
}
