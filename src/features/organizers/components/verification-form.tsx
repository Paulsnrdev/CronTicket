"use client";

import { CheckCircle2Icon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";

import { startDocumentUploadAction, submitVerificationAction } from "../actions";
import { DOCUMENT_KINDS, type DocumentKind } from "../schemas";

const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_BYTES = 10 * 1024 * 1024;

type Uploaded = { publicId: string; fileName: string };

// Uploads each document straight to Cloudinary as a private file, then sends them all for review.
export function VerificationForm() {
  const [uploaded, setUploaded] = useState<Partial<Record<DocumentKind, Uploaded>>>({});
  const [busy, setBusy] = useState<DocumentKind | "submitting" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(kind: DocumentKind, file: File) {
    setError(null);
    if (!TYPES.includes(file.type)) return setError("Use a PDF, or a JPG, PNG or WebP photo.");
    if (file.size > MAX_BYTES) return setError("That file is over 10 MB. Use a smaller one.");

    setBusy(kind);
    try {
      const signed = await startDocumentUploadAction(kind);
      if (!signed.ok) return setError(signed.error.message);
      const form = new FormData();
      for (const [name, value] of Object.entries(signed.data.fields)) form.append(name, value);
      form.append("file", file);
      const response = await fetch(signed.data.url, { method: "POST", body: form }).catch(() => null);
      const body = (await response?.json().catch(() => null)) as { public_id?: unknown; error?: { message?: unknown } } | null;
      if (!response?.ok || typeof body?.public_id !== "string") {
        const reason = typeof body?.error?.message === "string" ? ` (${body.error.message})` : "";
        return setError(`The upload didn't go through${reason}. Check your connection and try again.`);
      }
      const publicId = body.public_id;
      setUploaded((current) => ({ ...current, [kind]: { publicId, fileName: file.name } }));
    } finally {
      setBusy(null);
    }
  }

  async function submit() {
    setError(null);
    setBusy("submitting");
    const documents = Object.entries(uploaded).map(([kind, document]) => ({ kind, publicId: document.publicId }));
    const result = await submitVerificationAction(documents);
    setBusy(null);
    if (!result.ok) return setError(result.error.message);
    toast.success("Documents sent. We'll let you know when they've been reviewed.");
  }

  return (
    <div className="flex flex-col gap-4">
      <FormAlert message={error} />
      <ul className="flex flex-col gap-3">
        {(Object.keys(DOCUMENT_KINDS) as DocumentKind[]).map((kind) => (
          <DocumentSlot key={kind} kind={kind} uploaded={uploaded[kind]} busy={busy} onFile={(file) => void upload(kind, file)} />
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Documents are stored privately and only CronTicket staff reviewing your profile can see them.
      </p>
      <Button type="button" className="self-start" disabled={busy !== null || !uploaded.government_id} onClick={() => void submit()}>
        {busy === "submitting" ? "Sending…" : "Send for review"}
      </Button>
    </div>
  );
}

function DocumentSlot({ kind, uploaded, busy, onFile }: { kind: DocumentKind; uploaded: Uploaded | undefined; busy: DocumentKind | "submitting" | null; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const { label, hint, required } = DOCUMENT_KINDS[kind];

  return (
    <li className="flex flex-col gap-2 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-0.5">
        <span className="font-medium">
          {label} {!required && <span className="font-normal text-muted-foreground">(optional)</span>}
        </span>
        <span className="text-sm text-muted-foreground">{hint}</span>
        {uploaded && (
          <span className="flex items-center gap-1 text-sm">
            <CheckCircle2Icon className="size-4 shrink-0 text-success" aria-hidden />
            <span className="break-all">{uploaded.fileName}</span>
          </span>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept={TYPES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
      <Button type="button" size="sm" variant="outline" className="shrink-0 self-start sm:self-center" disabled={busy !== null} onClick={() => input.current?.click()}>
        {busy === kind ? "Uploading…" : uploaded ? "Replace" : "Upload"}
      </Button>
    </li>
  );
}
