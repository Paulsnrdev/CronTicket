"use client";

import { ClockIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

const MINUTE = 60 * 1000;

function remaining(startsAt: number, now: number) {
  const minutes = Math.floor((startsAt - now) / MINUTE);
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(mins, 1)}m`;
}

// The browser clock, to the minute, as an external store. On the server (and during hydration)
// it is null, so server and browser HTML match.
const subscribe = (onTick: () => void) => {
  const timer = setInterval(onTick, MINUTE / 4);
  return () => clearInterval(timer);
};
const currentMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;
const noClock = () => null;

// Time until the doors open. Empty on the server and once the event has started; the line's
// height is reserved either way so the page doesn't shift when it appears.
export function Countdown({ startsAt }: { startsAt: string }) {
  const start = new Date(startsAt).getTime();
  const now = useSyncExternalStore(subscribe, currentMinute, noClock);
  const show = now !== null && now < start;

  return (
    <p className="flex min-h-5 items-center gap-2 text-sm font-medium">
      {show && (
        <>
          <ClockIcon className="size-4 text-primary" aria-hidden />
          Starts in <span className="font-mono tabular-nums">{remaining(start, now)}</span>
        </>
      )}
    </p>
  );
}
