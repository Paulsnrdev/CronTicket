"use client";

import { useState, useTransition } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";

import { acceptTransferAction, cancelTransferAction } from "../actions";

export function CancelTransferButton({ transferId }: { transferId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-3">
      <FormAlert message={error} />
      <Button
        variant="outline"
        className="self-start"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await cancelTransferAction(transferId);
            setError(result.ok ? null : result.error.message);
          })
        }
      >
        {pending ? "Cancelling…" : "Cancel transfer"}
      </Button>
    </div>
  );
}

export function AcceptTransferButton({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-3">
      <FormAlert message={error} />
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            // On success the action redirects to the ticket.
            const result = await acceptTransferAction(token);
            if (!result.ok) setError(result.error.message);
          })
        }
      >
        {pending ? "Accepting…" : "Accept ticket"}
      </Button>
    </div>
  );
}
