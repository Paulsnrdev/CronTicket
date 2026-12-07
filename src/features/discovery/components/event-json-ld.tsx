import type { PublicEvent } from "../data";

const SCHEMA = "https://schema.org";

// schema.org Event data, which lets Google show the event (date, venue, price) in search results.
export function EventJsonLd({ event, url }: { event: PublicEvent; url: string }) {
  const online = event.format === "online";
  const data = {
    "@context": SCHEMA,
    "@type": "Event",
    name: event.title,
    description: event.summary,
    startDate: event.startsAt.toISOString(),
    endDate: event.endsAt.toISOString(),
    eventStatus: `${SCHEMA}/${event.status === "cancelled" ? "EventCancelled" : "EventScheduled"}`,
    eventAttendanceMode: `${SCHEMA}/${online ? "OnlineEventAttendanceMode" : "OfflineEventAttendanceMode"}`,
    location: online
      ? { "@type": "VirtualLocation", url }
      : {
          "@type": "Place",
          name: event.venueName,
          address: {
            "@type": "PostalAddress",
            streetAddress: event.address ?? undefined,
            addressLocality: event.city,
            addressRegion: event.state,
            addressCountry: event.country,
          },
        },
    image: event.bannerUrl ? [event.bannerUrl] : undefined,
    organizer: { "@type": "Organization", name: event.organizerName, url: new URL(`/organizers/${event.organizerSlug}`, url).toString() },
    offers: event.tiers
      .filter((tier) => tier.visibility === "public")
      .map((tier) => ({
        "@type": "Offer",
        name: tier.name,
        price: (tier.priceMinor / 100).toFixed(2),
        priceCurrency: event.currency,
        availability: `${SCHEMA}/${tier.status === "sold-out" ? "SoldOut" : tier.status === "not-started" ? "PreOrder" : "InStock"}`,
        validFrom: tier.salesStartAt?.toISOString(),
        url,
      })),
  };

  // "<" is escaped so text in the event (e.g. "</script>") can't end the script tag early.
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
  );
}
