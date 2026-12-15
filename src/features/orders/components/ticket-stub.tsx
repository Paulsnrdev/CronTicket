import { CircleCheckIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// A ticket as a ticket: an obsidian header with what it is, a perforated tear line, then the QR on
// white with the code under it. `unusable` replaces the QR with the reason (transferred, refunded…).
export function TicketStub({
  eventTitle,
  tierName,
  holder,
  position,
  code,
  checkedIn,
  unusable,
  children,
  className,
}: {
  eventTitle: string;
  tierName: string;
  holder: string;
  position?: string;
  code: string | null;
  checkedIn: boolean;
  unusable: string | null;
  // The QR code.
  children?: ReactNode;
  className?: string;
}) {
  return (
    <article className={cn("flex flex-col overflow-hidden rounded-xl border bg-card shadow-[0_24px_48px_-36px_rgb(22_20_15/0.5)]", className)}>
      <header className="dark flex flex-col gap-1 px-5 pt-5 pb-6">
        {position && <p className="eyebrow text-muted-foreground">{position}</p>}
        <p className="line-clamp-1 text-sm text-muted-foreground">{eventTitle}</p>
        <h3 className="text-xl font-semibold">{tierName}</h3>
        <p className="truncate text-sm">{holder}</p>
      </header>

      {/* The tear line: notches cut from both edges and a dashed rule between them. */}
      <div className="relative h-0" aria-hidden>
        <span className="absolute top-0 -left-3 size-6 -translate-y-1/2 rounded-full border bg-background" />
        <span className="absolute inset-x-5 top-0 border-t-2 border-dashed border-border" />
        <span className="absolute top-0 -right-3 size-6 -translate-y-1/2 rounded-full border bg-background" />
      </div>

      <div className="flex flex-1 flex-col items-center gap-4 px-5 pt-7 pb-6">
        {unusable ? (
          <p className="flex aspect-square w-full max-w-56 items-center justify-center rounded-md bg-muted text-sm font-semibold text-muted-foreground">
            {unusable}
          </p>
        ) : (
          <div className="w-full max-w-56 rounded-md bg-white p-1">{children}</div>
        )}
        {code && <p className="font-mono text-xl font-semibold tracking-[0.2em]">{code}</p>}
        {checkedIn && (
          <p className="flex items-center gap-1.5 text-sm font-medium text-success">
            <CircleCheckIcon className="size-4" aria-hidden />
            Checked in
          </p>
        )}
      </div>
    </article>
  );
}
