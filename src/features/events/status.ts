import type { eventStatus } from "@/db/schema/events";

type EventStatus = (typeof eventStatus.enumValues)[number];

// How an event's status reads to its organizer, and what it means for them.
export const EVENT_STATUS: Record<EventStatus, { label: string; detail: string; tone: "muted" | "primary" | "success" | "destructive" }> = {
  draft: { label: "Draft", detail: "Only you can see it. Add tickets, then publish it when you're ready.", tone: "muted" },
  pending_review: { label: "In review", detail: "We're checking it. It goes live once approved.", tone: "primary" },
  published: { label: "Live", detail: "On sale and visible to everyone.", tone: "success" },
  rejected: { label: "Changes needed", detail: "It wasn't approved. Update it and submit it again.", tone: "destructive" },
  suspended: { label: "Suspended", detail: "Hidden by CronTicket. Contact support.", tone: "destructive" },
  cancelled: { label: "Cancelled", detail: "Ticket holders are refunded.", tone: "muted" },
};
