import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type Tone = "neutral" | "primary" | "success" | "warning" | "destructive";

const DOT: Record<Tone, string> = {
  neutral: "bg-muted-foreground",
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
};

// A status label with a coloured dot. The colour is on the dot, never the text, so small labels keep
// full contrast in both themes, and the word itself carries the meaning (never colour alone).
export function StatusBadge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border bg-card px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", DOT[tone])} aria-hidden />
      {children}
    </span>
  );
}
