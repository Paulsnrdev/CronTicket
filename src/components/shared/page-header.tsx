import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// The title block at the top of every signed-in page: optional eyebrow, the h1, a line of context
// and the page's main actions, which wrap under the title on phones.
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-4", className)}>
      <div className="flex min-w-0 flex-col gap-1.5">
        {eyebrow && <p className="eyebrow text-muted-foreground">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold text-balance sm:text-3xl">{title}</h1>
        {description && <div className="max-w-2xl text-sm text-pretty text-muted-foreground sm:text-base">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
