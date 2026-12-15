"use client";

import { useState, useTransition, type ComponentProps } from "react";
import { toast } from "sonner";

import { useConfirm } from "@/components/shared/confirm-dialog";
import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/result";

type Props = {
  // A server action with its arguments already bound.
  action: () => Promise<Result<unknown>>;
  label: string;
  pendingLabel: string;
  // Asked before running, for things that are hard to undo.
  confirm?: string;
  success?: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
};

// A button that runs one server action and shows its error underneath. The action refreshes
// the page itself on success.
export function ActionButton({ action, label, pendingLabel, confirm, success, variant, size }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { confirm: ask, dialog } = useConfirm();

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant={variant}
        size={size}
        className="self-start"
        disabled={pending}
        onClick={async () => {
          if (confirm && !(await ask(confirm))) return;
          startTransition(async () => {
            const result = await action();
            setError(result.ok ? null : result.error.message);
            if (result.ok && success) toast.success(success);
          });
        }}
      >
        {pending ? pendingLabel : label}
      </Button>
      <FormAlert message={error} />
      {dialog}
    </div>
  );
}
