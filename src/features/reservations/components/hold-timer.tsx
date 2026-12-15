"use client";

import { TimerIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

// The browser clock as an external store, ticking each second. Null on the server and during
// hydration, so both render the same HTML.
const subscribe = (onTick: () => void) => {
  const timer = setInterval(onTick, 1000);
  return () => clearInterval(timer);
};
const currentSecond = () => Math.floor(Date.now() / 1000) * 1000;
const noClock = () => null;

const pad = (n: number) => String(n).padStart(2, "0");

// Counts down to the deadline the buyer is shown (the server keeps the hold a little longer).
export function HoldTimer({ deadline }: { deadline: string }) {
  const end = new Date(deadline).getTime();
  const now = useSyncExternalStore(subscribe, currentSecond, noClock);
  const left = now === null ? null : Math.max(0, Math.floor((end - now) / 1000));

  if (left === 0) {
    return (
      <p role="alert" className="flex min-h-12 items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm font-medium text-destructive">
        <TimerIcon className="size-4 shrink-0" aria-hidden />
        Time&apos;s up. Your tickets may have been released to other buyers.
      </p>
    );
  }

  // The last two minutes turn amber, so the buyer notices before the hold lapses.
  const ending = left !== null && left <= 120;
  return (
    <p
      className={cn(
        "flex min-h-12 items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm transition-colors",
        ending ? "border-warning/60 bg-warning/15" : "bg-card",
      )}
    >
      <span className="flex items-center gap-3">
        <TimerIcon className={cn("size-4 shrink-0", ending ? "text-foreground" : "text-primary")} aria-hidden />
        {ending ? "Hurry, your hold is ending" : "We're holding your tickets"}
      </span>
      {left !== null && (
        <span className="font-mono text-base font-semibold tabular-nums">
          {pad(Math.floor(left / 60))}:{pad(left % 60)}
        </span>
      )}
    </p>
  );
}
