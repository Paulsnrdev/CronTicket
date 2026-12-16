import { cn } from "@/lib/utils";

// Tickets sold against what's on offer: a bar, and the same in words for screen readers.
export function SoldBar({ sold, capacity, className }: { sold: number; capacity: number; className?: string }) {
  const share = capacity > 0 ? Math.min(100, Math.round((sold / capacity) * 100)) : 0;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {sold.toLocaleString("en-NG")} of {capacity.toLocaleString("en-NG")} sold · {share}%
      </p>
    </div>
  );
}
