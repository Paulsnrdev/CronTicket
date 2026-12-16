"use client";

import { SlidersHorizontalIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";

// Phones: the filters slide up from the bottom. Applying them navigates within the same page, so
// the panel closes itself on submit rather than staying open over the new results.
export function FiltersSheet({ active, children }: { active: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="h-10 gap-2">
          <SlidersHorizontalIcon aria-hidden />
          Filters
          {active > 0 && (
            <span className="flex size-5 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              {active}
              <span className="sr-only"> active</span>
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" title="Filters">
        <div className="p-5" onSubmitCapture={() => setOpen(false)}>
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
