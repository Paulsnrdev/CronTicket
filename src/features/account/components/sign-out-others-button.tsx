"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { authErrorMessage } from "@/features/auth/messages";
import { authClient } from "@/lib/auth-client";

export function SignOutOthersButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOutOthers() {
    setPending(true);
    setError(null);
    const { error } = await authClient.revokeOtherSessions();
    setPending(false);
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <FormAlert message={error} />
      <Button type="button" variant="outline" onClick={signOutOthers} disabled={pending} className="self-start">
        {pending ? "Signing out…" : "Sign out of other devices"}
      </Button>
    </div>
  );
}
