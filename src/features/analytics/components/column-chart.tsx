"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";

import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

import { niceTicks } from "../series";

export type Column = { day: string; label: string; value: number; detail: string };

type Props = {
  // Says what's plotted; there's one series, so no legend.
  title: string;
  columns: Column[];
  money?: boolean;
};

const compact = new Intl.NumberFormat("en-NG", { notation: "compact", maximumFractionDigits: 1 });
const tickLabel = (value: number, money: boolean) => (money ? `₦${compact.format(value / 100)}` : compact.format(value));

// One series of daily columns. The whole plot is the hover target (the pointer picks the nearest
// day), and arrow keys move through the days when it has focus. Every value is also in the
// table view under the chart.
export function ColumnChart({ title, columns, money = false }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const ticks = niceTicks(Math.max(0, ...columns.map((c) => c.value)));
  const top = ticks.at(-1) || 1;
  // A label every few columns, counted back from the latest day so it's always labelled.
  const every = Math.ceil(columns.length / 6);
  const current = active === null ? null : columns[active];
  const format = (value: number) => (money ? formatMoney(value) : value.toLocaleString("en-NG"));

  function pick(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * columns.length);
    setActive(Math.min(columns.length - 1, Math.max(0, index)));
  }

  function step(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
    if (event.key === "Home") setActive(0);
    else if (event.key === "End") setActive(columns.length - 1);
    else if (event.key in moves) setActive((i) => Math.min(columns.length - 1, Math.max(0, (i ?? columns.length) + moves[event.key])));
    else return;
    event.preventDefault();
  }

  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-2">
      {/* Y axis: round ticks, compact once they reach thousands. */}
      <div className="relative h-48 text-right text-xs text-muted-foreground tabular-nums" aria-hidden>
        {ticks.map((tick) => (
          <span key={tick} className="absolute right-0 block translate-y-1/2" style={{ bottom: `${(tick / top) * 100}%` }}>
            {tickLabel(tick, money)}
          </span>
        ))}
        <span className="invisible block">{tickLabel(top, money)}</span>
      </div>

      <div
        role="group"
        aria-label={`${title}. Use the arrow keys to read each day.`}
        tabIndex={0}
        onPointerMove={pick}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive((i) => i ?? columns.length - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={step}
        className="relative h-48 rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
      >
        {ticks.map((tick) => (
          <div key={tick} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${(tick / top) * 100}%` }} aria-hidden />
        ))}
        <div className="absolute inset-0 flex items-end justify-around gap-0.5" aria-hidden>
          {columns.map((column, i) => (
            <div key={column.day} className="flex h-full flex-1 items-end justify-center">
              {column.value > 0 && (
                <div
                  className={cn("w-full max-w-6 rounded-t-sm bg-primary transition-opacity", active !== null && active !== i && "opacity-60")}
                  style={{ height: `max(2px, ${(column.value / top) * 100}%)` }}
                />
              )}
            </div>
          ))}
        </div>
        {current && active !== null && (
          <div
            className="pointer-events-none absolute bottom-full z-10 mb-2 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-sm whitespace-nowrap text-popover-foreground shadow-md"
            style={{ left: `clamp(4rem, ${((active + 0.5) / columns.length) * 100}%, calc(100% - 4rem))` }}
          >
            <span className="block font-semibold tabular-nums">{format(current.value)}</span>
            <span className="block text-muted-foreground">{current.detail}</span>
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {current ? `${format(current.value)}. ${current.detail}` : ""}
        </p>
      </div>

      <div />
      <div className="mt-2 flex justify-around text-xs text-muted-foreground" aria-hidden>
        {columns.map((column, i) => (
          <span key={column.day} className="flex-1 text-center whitespace-nowrap">
            {(columns.length - 1 - i) % every === 0 ? column.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
