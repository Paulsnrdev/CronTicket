import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

// Private areas are kept out of search. /ocean is deliberately not listed: robots.txt is public,
// and naming the admin path here would advertise it. It is noindex and 404s when signed out.
// "/organizer/" and "/organizer$" rather than "/organizer", which would also block /organizers/*.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/account", "/organizer$", "/organizer/", "/scan", "/api/", "/newsletter"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
