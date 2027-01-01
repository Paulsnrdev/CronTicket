import type { MetadataRoute } from "next";

import { getSitemapEntries } from "@/features/discovery/queries";
import { env } from "@/lib/env";

// Built from the database on request (cached for an hour), so new events appear without a deploy.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Loads at request time, so env vars are only read after it (builds have none).
  const { events, organizers } = await getSitemapEntries();
  const base = env().NEXT_PUBLIC_APP_URL;

  return [
    { url: base, changeFrequency: "daily", priority: 1 },
    { url: `${base}/events`, changeFrequency: "hourly", priority: 0.9 },
    ...["about", "pricing", "help", "contact"].map((path) => ({ url: `${base}/${path}`, changeFrequency: "monthly" as const, priority: 0.5 })),
    ...["refund-policy", "terms", "privacy"].map((path) => ({ url: `${base}/${path}`, changeFrequency: "yearly" as const, priority: 0.3 })),
    ...events.map((event) => ({
      url: `${base}/events/${event.slug}`,
      lastModified: event.updatedAt,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...organizers.map((organizer) => ({
      url: `${base}/organizers/${organizer.slug}`,
      lastModified: organizer.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];
}
