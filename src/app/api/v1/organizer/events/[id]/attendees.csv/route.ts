import { z } from "zod";

import { getDb } from "@/db";
import { attendeesForExport } from "@/features/attendees/queries";
import { readAttendeeFilters } from "@/features/attendees/schemas";
import { toCsv } from "@/features/attendees/csv";
import { getOrganizerEvent } from "@/features/events/queries";
import { currentOrganizer } from "@/features/organizers/current";
import { withErrorHandling } from "@/lib/api-response";
import { utcToZonedInputs } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";

const STATUS = { valid: "Valid", cancelled: "Cancelled", refunded: "Refunded" } as const;

// The attendee list as CSV, with the same filters as the page. Contains buyers' contact details,
// so it's never cached and only the event's own organizer gets it.
export const GET = withErrorHandling(async (request, { params }: RouteContext<"/api/v1/organizer/events/[id]/attendees.csv">) => {
  const organizer = await currentOrganizer();
  if ("ok" in organizer) {
    if (!organizer.ok) throw new AppError(organizer.error.code, organizer.error.message);
    throw new AppError("FORBIDDEN", "Only organizers can export attendees.");
  }
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new AppError("NOT_FOUND", "Event not found.");
  if (!(await rateLimit("attendees-csv", organizer.user.id, 30, "10 m"))) {
    throw new AppError("RATE_LIMITED", "Too many exports. Wait a few minutes and try again.");
  }

  const db = getDb();
  const event = await getOrganizerEvent(db, organizer.organizerId, id.data);
  if (!event) throw new AppError("NOT_FOUND", "Event not found.");
  const filters = readAttendeeFilters(Object.fromEntries(new URL(request.url).searchParams));
  const rows = await attendeesForExport(db, organizer.organizerId, event.id, filters);

  const local = (date: Date | null) => {
    if (!date) return null;
    const { date: day, time } = utcToZonedInputs(date, event.timezone);
    return `${day} ${time}`;
  };
  const csv = toCsv(
    ["Ticket code", "Attendee", "Attendee email", "Ticket type", "Status", "Checked in", "Order", "Buyer", "Buyer email", "Buyer phone", "Complimentary", "Ordered"],
    rows.map((row) => [
      row.code,
      row.holderName,
      row.holderEmail,
      row.tierName,
      STATUS[row.status],
      local(row.checkedInAt),
      row.reference,
      row.buyerName,
      row.buyerEmail,
      row.buyerPhone || null,
      row.isComplimentary ? "Yes" : "No",
      local(row.orderedAt),
    ]),
  );

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="attendees-${event.slug}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
});
