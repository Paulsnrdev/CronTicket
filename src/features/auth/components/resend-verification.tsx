"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

import { authErrorMessage } from "../messages";

export function ResendVerification({ email }: { email: string }) {
  const [pending, setPending] = useState(false);

  async function resend() {
    setPending(true);
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/verified" });
    setPending(false);
    if (error) toast.error(authErrorMessage(error));
    else toast.success(`We've sent a new confirmation link to ${email}.`);
  }

  return (
    <Button variant="outline" disabled={pending} onClick={resend}>
      {pending ? "Sending…" : "Resend confirmation email"}
    </Button>
  );
}
