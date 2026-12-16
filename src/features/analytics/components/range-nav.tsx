import Link from "next/link";

import { cn } from "@/lib/utils";

import { RANGE_LABEL, RANGES, type Range } from "../series";

// Pills for the chart's date range. 30 days is the default, so it has no query string.
export function RangeNav({ current, base }: { current: Range; base: string }) {
  return (
    <nav aria-label="Date range" className="flex gap-1 rounded-full bg-card p-1 text-sm ring-1 ring-foreground/10">
      {RANGES.map((option) => (
        <Link
          key={option}
          href={option === "30" ? base : `${base}?range=${option}`}
          aria-current={option === current ? "page" : undefined}
          scroll={false}
          className={cn("rounded-full px-3 py-1 whitespace-nowrap", option === current ? "bg-foreground font-medium text-background" : "text-muted-foreground hover:text-foreground")}
        >
          {RANGE_LABEL[option]}
        </Link>
      ))}
    </nav>
  );
}
