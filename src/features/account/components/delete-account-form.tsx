"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authErrorMessage } from "@/features/auth/messages";
import { authClient } from "@/lib/auth-client";

// The server's rules (features/account/deletion.ts) run again on delete; `blocker` only saves a
// pointless attempt. A Google-only account has no password: a recent sign-in stands in for it.
export function DeleteAccountForm({ hasPassword, blocker }: { hasPassword: boolean; blocker: string | null }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  if (blocker) return <p className="text-sm text-muted-foreground">{blocker}</p>;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!confirmed) return setError("Tick the box to confirm you want to delete your account.");
    if (hasPassword && !password) return setError("Enter your password.");

    setDeleting(true);
    const { error } = await authClient.deleteUser(hasPassword ? { password } : {});
    if (error) {
      setDeleting(false);
      // Our own refusals (server/auth.ts beforeDelete) carry a message but no known code.
      const known = authErrorMessage(error);
      setError(error.code && known !== authErrorMessage({}) ? known : (error.message ?? known));
      return;
    }
    toast.success("Your account has been deleted.");
    router.replace("/");
    router.refresh();
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <FormAlert message={error} />
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
          <li>You&apos;ll be signed out everywhere, and you can&apos;t undo this.</li>
          <li>Your past orders stay on record, as the law requires, but no longer linked to an account.</li>
          <li>You can still open past orders from the links in your confirmation emails.</li>
        </ul>
        {hasPassword && (
          <Field>
            <FieldLabel htmlFor="delete-password">Your password</FieldLabel>
            <Input
              id="delete-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
        )}
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-0.5 size-4 shrink-0 accent-destructive" />
          <span>I understand my account will be deleted for good.</span>
        </label>
        <Button type="submit" variant="destructive" className="self-start" disabled={deleting}>
          {deleting ? "Deleting…" : "Delete my account"}
        </Button>
      </FieldGroup>
    </form>
  );
}
