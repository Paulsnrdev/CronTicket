import { cn } from "@/lib/utils";

import { EVENT_STATUS } from "../status";

const DOT = { muted: "bg-muted-foreground", primary: "bg-primary", success: "bg-success", destructive: "bg-destructive" } as const;

// The colour is on a dot, not the text, so small labels keep full contrast in both themes.
export function EventStatusBadge({ status }: { status: keyof typeof EVENT_STATUS }) {
  const { label, tone } = EVENT_STATUS[status];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap">
      <span className={cn("size-2 rounded-full", DOT[tone])} aria-hidden />
      {label}
    </span>
  );
}
