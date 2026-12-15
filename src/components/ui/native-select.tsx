import * as React from "react";

import { cn } from "@/lib/utils";

// A plain <select>: it works before JavaScript loads and uses the phone's own picker.
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-10 w-full rounded-md border border-input bg-card px-3 text-base outline-none transition-[border-color,box-shadow] hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };
