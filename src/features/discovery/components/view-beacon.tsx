"use client";

import { useEffect } from "react";

// Counts a page view for "Trending". Sent from the browser (not during render) because event
// pages are served from cache, and most bots don't run JavaScript.
export function ViewBeacon({ eventId }: { eventId: string }) {
  useEffect(() => {
    navigator.sendBeacon?.(`/api/v1/events/${eventId}/views`);
  }, [eventId]);
  return null;
}
