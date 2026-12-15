"use client";

import { LogOutIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

// Shared by the button below and the header's account and mobile menus.
export function useSignOut() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    const { error } = await authClient.signOut();
    if (error) {
      setPending(false);
      toast.error("Couldn't sign you out. Please try again.");
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return { pending, signOut };
}

export function SignOutButton({ variant = "outline", className }: Pick<ComponentProps<typeof Button>, "variant" | "className">) {
  const { pending, signOut } = useSignOut();

  return (
    <Button variant={variant} className={className} disabled={pending} onClick={signOut}>
      <LogOutIcon aria-hidden />
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
