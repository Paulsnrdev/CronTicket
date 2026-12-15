import { cn } from "cn";

import { BADGE_LABELS, type EventBadge } from "../badges";

// Solid backgrounds throughout, since badges also sit on top of banner images.
const BADGE_STYLES: Record<EventBadge | "featured", string> = {
  cancelled: "border-destructive bg-background text-destructive",
  ended: "border-border bg-background text-muted-foreground",
  "sold-out": "border-destructive bg-background text-destructive",
  "selling-fast": "border-transparent bg-primary text-primary-foreground",
  "coming-soon": "border-border bg-background text-foreground",
  presale: "border-transparent bg-highlight text-highlight-foreground",
  free: "border-border bg-secondary text-secondary-foreground",
  featured: "border-transparent bg-highlight text-highlight-foreground",
};

export function EventBadges({
  badges,
  featured = false,
  className,
}: {
  badges: EventBadge[];
  featured?: boolean;
  className?: string;
}) {
  const shown: (EventBadge | "featured")[] = featured ? ["featured", ...badges] : badges;
  if (shown.length === 0) return null;

  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)} aria-label="Status">
      {shown.map((badge) => (
        <li
          key={badge}
          className={cn("rounded-full border px-2 py-0.5 text-xs font-semibold", BADGE_STYLES[badge])}
        >
          {badge === "featured" ? "Featured" : BADGE_LABELS[badge]}
        </li>
      ))}
    </ul>
  );
}
