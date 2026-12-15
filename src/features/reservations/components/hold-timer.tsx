"use client";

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

// Counts down to the deadline the buyer is shown (the server keeps the hold a little longer).
export function HoldTimer({ deadline }: { deadline: string }) {
  const end = new Date(deadline).getTime();
  const now = useSyncExternalStore(subscribe, currentSecond, noClock);
  const left = now === null ? null : Math.max(0, Math.floor((end - now) / 1000));

  if (left === 0) {
    return (
      <p role="alert" className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
        <TimerIcon className="size-4" aria-hidden />
        Time&apos;s up. Your tickets may have been released to other buyers.
      </p>
    );
  }

  return (
    <p className="flex min-h-9 items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
      <TimerIcon className="size-4 text-primary" aria-hidden />
      {left !== null && (
        <>
          Tickets held for{" "}
          <span className="font-mono font-semibold tabular-nums">
            {pad(Math.floor(left / 60))}:{pad(left % 60)}
          </span>
        </>
      )}
    </p>
  );
}
