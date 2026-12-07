import { NavigationIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { env } from "@/lib/env";

type Venue = {
  venueName: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
};

// Coordinates when the organizer set a pin, otherwise the written address.
function mapQuery(venue: Venue) {
  if (venue.latitude !== null && venue.longitude !== null) return `${venue.latitude},${venue.longitude}`;
  return [venue.venueName, venue.address, venue.city, venue.state, "Nigeria"].filter(Boolean).join(", ");
}

// Embedded Google map (when a key is configured) plus a directions link that always works.
export function EventMap({ venue }: { venue: Venue }) {
  const query = mapQuery(venue);
  const key = env().GOOGLE_MAPS_EMBED_API_KEY;
  const directions = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

  return (
    <div className="flex flex-col gap-3">
      {key && (
        <iframe
          title={`Map showing ${venue.venueName ?? "the venue"}`}
          src={`https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}`}
          className="aspect-video w-full rounded-xl border-0 bg-muted"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      )}
      <Button variant="outline" asChild className="self-start">
        <a href={directions} target="_blank" rel="noopener noreferrer">
          <NavigationIcon aria-hidden />
          Get directions
        </a>
      </Button>
    </div>
  );
}
