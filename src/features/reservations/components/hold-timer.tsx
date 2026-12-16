"use client";

import { cn } from "cn";
import { TimerIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

// The browser clock as an external store, ticking each second. Null on the server and during
// hydration, so both render the same HTML.
const subscribe = (onTick: () => void) => {
  const timer = setInterval(onTick, 1000);
  return () => clearInterval(timer);
};
const currentSecond = () => Math.floor(Date.now() / 1000) * 1000;
const noClock = () => null;

const pad = (n: number) => String(n).padStart(2, "0");

// The last stretch, when the timer turns red.
const URGENT_SECONDS = 120;

// Counts down to the deadline the buyer is shown (the server keeps the hold a little longer).
export function HoldTimer({ deadline }: { deadline: string }) {
  const end = new Date(deadline).getTime();
  const now = useSyncExternalStore(subscribe, currentSecond, noClock);
  const left = now === null ? null : Math.max(0, Math.floor((end - now) / 1000));

  if (left === 0) {
    return (
      <p role="alert" className="flex items-center gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
        <TimerIcon className="size-4" aria-hidden />
        Time&apos;s up. Your tickets may have been released to other buyers.
      </p>
    );
  }

  return (
    <p
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-xl px-4 py-3 text-sm ring-1",
        left !== null && left <= URGENT_SECONDS
          ? "bg-destructive/10 text-destructive ring-destructive/30"
          : "bg-card ring-foreground/10",
      )}
    >
      <TimerIcon className={cn("size-4", left !== null && left <= URGENT_SECONDS ? "text-destructive" : "text-primary")} aria-hidden />
      {left !== null && (
        <>
          Tickets held for{" "}
          <span className="font-mono text-base font-bold tabular-nums">
            {pad(Math.floor(left / 60))}:{pad(left % 60)}
          </span>
        </>
      )}
    </p>
  );
}
