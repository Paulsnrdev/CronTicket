import { z } from "zod";

import { EVENT_TIMEZONES, zonedTimeToUtc } from "@/lib/dates";
import { STATES } from "@/lib/nigeria";

import { parseMapLink } from "./map-link";

export const AGE_LIMITS = ["13", "16", "18", "21"] as const;

// The longest an event can run; longer than this is almost always a typo in the end date.
export const MAX_EVENT_DAYS = 30;

const timezones = EVENT_TIMEZONES.map((zone) => zone.value) as [string, ...string[]];
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");
const time = z.string().regex(/^\d{2}:\d{2}$/, "Choose a time.");

// One schema for the whole wizard, shared by the form (which checks it step by step) and the
// server action (which checks all of it again). Fields for the other format stay as empty strings.
export const eventDetailsSchema = z
  .object({
    title: z.string().trim().min(5, "Use at least 5 characters.").max(100, "Keep it under 100 characters."),
    categoryId: z.uuid("Choose a category."),
    summary: z.string().trim().min(20, "Use at least 20 characters.").max(200, "Keep it under 200 characters."),
    description: z.string().trim().min(50, "Use at least 50 characters.").max(5000, "Keep it under 5,000 characters."),
    startDate: date,
    startTime: time,
    endDate: date,
    endTime: time,
    timezone: z.enum(timezones, "Choose a timezone."),
    format: z.enum(["physical", "online"]),
    venueName: z.string().trim().max(120, "Keep it under 120 characters."),
    address: z.string().trim().max(200, "Keep it under 200 characters."),
    city: z.string().trim().max(60, "Keep it under 60 characters."),
    state: z.union([z.literal(""), z.enum(STATES)], "Choose a state."),
    mapLink: z.string().trim().max(2000),
    onlineUrl: z.string().trim().max(500, "Keep it under 500 characters."),
    feeBearer: z.enum(["buyer", "organizer"]),
    refundPolicy: z.enum(["no_refunds", "until_7_days"]),
    minAge: z.union([z.literal(""), z.enum(AGE_LIMITS)]),
  })
  .superRefine((value, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });

    if (date.safeParse(value.startDate).success && time.safeParse(value.startTime).success &&
        date.safeParse(value.endDate).success && time.safeParse(value.endTime).success) {
      const startsAt = zonedTimeToUtc(value.startDate, value.startTime, value.timezone);
      const endsAt = zonedTimeToUtc(value.endDate, value.endTime, value.timezone);
      if (endsAt <= startsAt) issue("endTime", "The event must end after it starts.");
      else if (endsAt.getTime() - startsAt.getTime() > MAX_EVENT_DAYS * 24 * 60 * 60 * 1000) {
        issue("endDate", `An event can run for at most ${MAX_EVENT_DAYS} days.`);
      }
    }

    if (value.format === "physical") {
      if (value.venueName.length < 2) issue("venueName", "Enter the venue's name.");
      if (value.address.length < 5) issue("address", "Enter the street address.");
      if (value.city.length < 2) issue("city", "Enter the city.");
      if (!value.state) issue("state", "Choose a state.");
      if (value.mapLink && !parseMapLink(value.mapLink)) {
        issue("mapLink", "We couldn't find a location in that link. Open the place in Google Maps and copy the link from the address bar.");
      }
    } else if (!/^https:\/\/[^\s/]+\.[^\s]+$/.test(value.onlineUrl)) {
      issue("onlineUrl", "Enter the full https:// link attendees will use to join.");
    }
  });

export type EventDetailsInput = z.input<typeof eventDetailsSchema>;
export type EventDetails = z.output<typeof eventDetailsSchema>;

// Which fields each wizard step owns, so "Next" only checks those.
export const DETAILS_STEPS = [
  { title: "Basics", fields: ["title", "categoryId", "summary", "description"] },
  { title: "Date and time", fields: ["startDate", "startTime", "endDate", "endTime", "timezone"] },
  { title: "Location", fields: ["format", "venueName", "address", "city", "state", "mapLink", "onlineUrl"] },
  { title: "Fees and policies", fields: ["feeBearer", "refundPolicy", "minAge"] },
] as const satisfies { title: string; fields: (keyof EventDetailsInput)[] }[];
