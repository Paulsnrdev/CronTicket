"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";

import { copyEventWeeklyAction } from "../actions";

const WEEKS = Array.from({ length: 12 }, (_, i) => i + 1);

export function RepeatWeekly({ eventId }: { eventId: string }) {
  const [weeks, setWeeks] = useState(4);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await copyEventWeeklyAction(eventId, weeks);
          if (!result.ok) return setError(result.error.message);
          setError(null);
          const { created } = result.data;
          toast.success(
            created === 0
              ? "Those weeks already have a copy."
              : `${created} ${created === 1 ? "copy" : "copies"} saved as drafts.`,
          );
        });
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Copy to the next
          <NativeSelect value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="w-36">
            {WEEKS.map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "week" : "weeks"}
              </option>
            ))}
          </NativeSelect>
        </label>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Copying…" : "Make copies"}
        </Button>
      </div>
      <FormAlert message={error} />
    </form>
  );
}
