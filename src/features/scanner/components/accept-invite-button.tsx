"use client";

import { CircleCheckIcon } from "lucide-react";
import { useState, useTransition } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";

import { acceptScannerInviteAction } from "../actions";

export function AcceptInviteButton({ token, eventTitle }: { token: string; eventTitle: string }) {
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [pending, startTransition] = useTransition();

  if (accepted) {
    return (
      <p role="status" className="flex items-center gap-2 font-medium">
        <CircleCheckIcon className="size-5 shrink-0 text-primary" aria-hidden />
        You&apos;re on the door team for {eventTitle}.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <FormAlert message={error} />
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await acceptScannerInviteAction(token);
            if (result.ok) setAccepted(true);
            else setError(result.error.message);
          })
        }
      >
        {pending ? "Accepting…" : "Accept invitation"}
      </Button>
    </div>
  );
}
