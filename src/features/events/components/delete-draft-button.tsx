"use client";

import { Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";

import { deleteEventDraftAction } from "../actions";

export function DeleteDraftButton({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="destructive"
        size="sm"
        className="self-start"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Delete this draft event? This cannot be undone.")) return;
          startTransition(async () => {
            const result = await deleteEventDraftAction(eventId);
            if (!result.ok) {
              setError(result.error.message);
              return;
            }
            toast.success("Draft deleted.");
            router.push("/organizer/events");
            router.refresh();
          });
        }}
      >
        <Trash2Icon aria-hidden />
        {pending ? "Deleting…" : "Delete draft"}
      </Button>
      <FormAlert message={error} />
    </div>
  );
}
