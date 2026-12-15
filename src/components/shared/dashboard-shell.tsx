import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// The frame of every signed-in area: navigation in a sidebar from laptop width (under the header on
// smaller screens) and the page beside it. Each area brings its own sidebar, so the attendee hub,
// the organizer studio and the admin console are recognisably different places.
export function DashboardShell({ sidebar, children, className }: { sidebar: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("page-container grid flex-1 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12", className)}>
      <aside className="lg:sticky lg:top-16 lg:h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:py-10">{sidebar}</aside>
      <main className="min-w-0 py-8 lg:py-10">{children}</main>
    </div>
  );
}
