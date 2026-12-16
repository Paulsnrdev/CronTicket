import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";

// Form-level message (not tied to one field). role="alert" makes screen readers announce it.
export function FormAlert({ message, tone = "error" }: { message: string | null; tone?: "error" | "success" }) {
  if (!message) return null;
  const Icon = tone === "error" ? CircleAlertIcon : CircleCheckIcon;
  return (
    <Alert
      variant={tone === "error" ? "destructive" : "default"}
      role="alert"
      className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-300"
    >
      <Icon aria-hidden />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
