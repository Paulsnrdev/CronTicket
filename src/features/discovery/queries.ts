import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";

import { getDb } from "@/db";
import { logger } from "@/lib/logger";

import * as data from "./data";
import type { EventFilters } from "./filters";
import { trendingEventIds } from "./views";

// Cache tags. "events" covers every listing; the others one page each. Event and organizer
// edits (Phase 6) must call revalidateTag/updateTag with the matching tags.
export const EVENTS_TAG = "events";
export const eventTag = (slug: string) => `event:${slug}`;
export const organizerTag = (slug: string) => `organizer:${slug}`;

// Listings are cached for a minute and shared by every visitor. `connection()` makes them load
// at request time rather than during `next build`, which has no database access (CI builds
// without secrets). Pages that await params or searchParams already load at request time.

async function cachedFeatured() {
  "use cache";
  cacheLife("minutes");
  cacheTag(EVENTS_TAG);
  return data.featuredEvents(getDb(), new Date());
}

async function cachedUpcoming() {
  "use cache";
  cacheLife("minutes");
  cacheTag(EVENTS_TAG);
  return data.upcomingEvents(getDb(), new Date());
}

async function cachedFree() {
  "use cache";
  cacheLife("minutes");
  cacheTag(EVENTS_TAG);
  return data.freeEvents(getDb(), new Date());
}

async function cachedInCity(city: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(EVENTS_TAG);
  return data.eventsInCity(getDb(), city, new Date());
}

async function cachedTrending() {
  "use cache";
  cacheLife("minutes");
  cacheTag(EVENTS_TAG);
  // Trending is a nice-to-have: if Redis is down, the section is hidden instead of the page failing.
  const ids = await trendingEventIds(4).catch((error: unknown) => {
    logger.error("Trending lookup failed", { error: String(error) });
    return [];
  });
  return data.eventsByIds(getDb(), ids, new Date());
}

async function cachedCategories() {
  "use cache";
  cacheLife("hours");
  // Tagged so an admin's change to the categories shows at once.
  cacheTag(EVENTS_TAG);
  return data.listCategories(getDb());
}

async function cachedFeaturedOrganizers() {
  "use cache";
  cacheLife("hours");
  cacheTag(EVENTS_TAG);
  return data.featuredOrganizers(getDb(), new Date());
}

async function cachedSitemap() {
  "use cache";
  cacheLife("hours");
  cacheTag(EVENTS_TAG);
  return data.sitemapEntries(getDb());
}

const atRequestTime =
  <A extends unknown[], R>(load: (...args: A) => Promise<R>) =>
  async (...args: A): Promise<R> => {
    await connection();
    return load(...args);
  };

export const getFeaturedEvents = atRequestTime(cachedFeatured);
export const getUpcomingEvents = atRequestTime(cachedUpcoming);
export const getFreeEvents = atRequestTime(cachedFree);
export const getEventsInCity = atRequestTime(cachedInCity);
export const getTrendingEvents = atRequestTime(cachedTrending);
export const getCategories = atRequestTime(cachedCategories);
export const getFeaturedOrganizers = atRequestTime(cachedFeaturedOrganizers);
export const getSitemapEntries = atRequestTime(cachedSitemap);

export async function searchEvents(filters: EventFilters) {
  "use cache";
  cacheLife("minutes");
  cacheTag(EVENTS_TAG);
  return data.searchEvents(getDb(), filters, new Date());
}

export async function getEvent(slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(EVENTS_TAG, eventTag(slug));
  return data.getPublicEvent(getDb(), slug, new Date());
}

export async function getRelatedEvents(event: { id: string; categorySlug: string }) {
  "use cache";
  cacheLife("minutes");
  cacheTag(EVENTS_TAG);
  return data.relatedEvents(getDb(), event, new Date());
}

export async function getOrganizer(slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(EVENTS_TAG, organizerTag(slug));
  return data.getOrganizerPage(getDb(), slug, new Date());
}
