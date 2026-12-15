import {
  BriefcaseIcon,
  ChurchIcon,
  CpuIcon,
  GraduationCapIcon,
  HammerIcon,
  LaughIcon,
  MusicIcon,
  PaletteIcon,
  PartyPopperIcon,
  SparklesIcon,
  TentIcon,
  TrophyIcon,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import { createElement } from "react";
import { cn } from "cn";

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  "concerts-music": MusicIcon,
  "nightlife-parties": PartyPopperIcon,
  "technology-conferences": CpuIcon,
  sports: TrophyIcon,
  "arts-culture": PaletteIcon,
  "workshops-training": HammerIcon,
  "business-networking": BriefcaseIcon,
  festivals: TentIcon,
  "religious-events": ChurchIcon,
  education: GraduationCapIcon,
  "comedy-entertainment": LaughIcon,
};

export function CategoryIcon({ slug, className }: { slug: string; className?: string }) {
  return createElement(CATEGORY_ICONS[slug] ?? SparklesIcon, { className, "aria-hidden": true });
}

type EventBannerProps = {
  bannerUrl: string | null;
  categorySlug: string;
  // Set on the one banner most likely to be the largest thing on screen (LCP), so it loads first.
  // Pages stream, so a <head> preload can't name it in time; a high fetch priority can.
  priority?: boolean;
  sizes: string;
  className?: string;
};

// The event's image, or an obsidian placeholder with the category icon until one is uploaded.
// Decorative either way: the event title is always right next to it.
export function EventBanner({ bannerUrl, categorySlug, priority = false, sizes, className }: EventBannerProps) {
  if (bannerUrl) {
    return (
      <div className={cn("relative overflow-hidden bg-muted", className)}>
        <Image
          src={bannerUrl}
          alt=""
          fill
          sizes={sizes}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          className="object-cover"
        />
      </div>
    );
  }

  return (
    <div className={cn("dark flex items-center justify-center bg-card", className)} aria-hidden>
      <CategoryIcon slug={categorySlug} className="size-[22%] max-h-16 max-w-16 min-w-6 stroke-[1.25] text-primary" />
    </div>
  );
}
