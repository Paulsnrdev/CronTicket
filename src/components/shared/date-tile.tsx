import { formatDay, formatMonth } from "@/lib/dates";

// A calendar leaf: the month over the day, in the event's timezone.
export function DateTile({ date, timeZone }: { date: Date; timeZone: string }) {
  return (
    <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-card ring-1 ring-foreground/10" aria-hidden>
      <span className="text-xs leading-none font-bold text-primary uppercase">{formatMonth(date, timeZone)}</span>
      <span className="text-lg leading-tight font-extrabold">{formatDay(date, timeZone)}</span>
    </span>
  );
}
