"use client";

import { SlidersHorizontalIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";

// Phones: the filters form in a bottom sheet. The page gives this a key built from the filters, so
// applying them (a navigation to the new URL) remounts it closed.
export function FiltersSheet({ active, children }: { active: number; children: ReactNode }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="lg:hidden">
          <SlidersHorizontalIcon aria-hidden />
          Filters
          {active > 0 && (
            <span className="ml-0.5 inline-flex size-5 items-center justify-center rounded-full bg-foreground text-[0.6875rem] font-semibold text-background">
              {active}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" title="Filter events">
        <div className="px-5 pt-4 pb-8">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
