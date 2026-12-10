// A short label for a ticket that can't simply be shown at the door, or null when it can.
export function ticketStatusLabel(ticket: { status: "valid" | "cancelled" | "refunded"; checkedInAt: Date | null }): string | null {
  if (ticket.status === "refunded") return "Refunded";
  if (ticket.status === "cancelled") return "Cancelled";
  if (ticket.checkedInAt) return "Checked in";
  return null;
}
