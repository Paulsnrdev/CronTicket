import { cn } from "cn";

import { BADGE_LABELS, type EventBadge } from "../badges";

// Solid backgrounds throughout, since badges also sit on top of banner images.
const BADGE_STYLES: Record<EventBadge | "featured", string> = {
  cancelled: "bg-card text-destructive",
  ended: "bg-card text-muted-foreground",
  "sold-out": "bg-card text-destructive",
  "selling-fast": "bg-primary text-primary-foreground",
  "coming-soon": "bg-card text-foreground",
  presale: "bg-highlight text-highlight-foreground",
  free: "bg-card text-foreground",
  featured: "bg-highlight text-highlight-foreground",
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
          className={cn("rounded-sm px-2 py-1 text-[0.6875rem] leading-none font-semibold tracking-wide uppercase shadow-sm", BADGE_STYLES[badge])}
        >
          {badge === "featured" ? "Featured" : BADGE_LABELS[badge]}
        </li>
      ))}
    </ul>
  );
}
