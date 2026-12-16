import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const DOT = { muted: "bg-muted-foreground", primary: "bg-primary", success: "bg-success", destructive: "bg-destructive" } as const;

export type PillTone = keyof typeof DOT;

// A small state label. The colour is on a dot, not the text, so the label keeps full contrast.
export function StatusPill({ tone = "muted", children }: { tone?: PillTone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap">
      <span className={cn("size-2 rounded-full", DOT[tone])} aria-hidden />
      {children}
    </span>
  );
}
