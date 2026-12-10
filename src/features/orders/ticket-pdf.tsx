import "server-only";

import { Document, Page, Path, Rect, renderToBuffer, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";

import { REFUND_POLICIES, type RefundPolicy } from "@/features/checkout/refund-policy";
import { formatEventRange } from "@/lib/dates";
import { QR_QUIET_ZONE, qrPath } from "@/lib/qr";

// What a ticket PDF needs: a whole order (the order page, the email) or one ticket (an account).
export type TicketsDocument = {
  reference: string;
  refundPolicy: RefundPolicy;
  event: {
    title: string;
    startsAt: Date;
    endsAt: Date;
    timezone: string;
    format: "physical" | "online";
    venueName: string | null;
    address: string | null;
    city: string | null;
    minAge: number | null;
  };
  tickets: { id: string; code: string; tokenVersion: number; tierName: string; holderName: string; status: "valid" | "cancelled" | "refunded" }[];
};
type DocumentTicket = TicketsDocument["tickets"][number];

// The light theme's tokens (app/globals.css); a PDF can't read CSS variables.
const INK = "#0f172a";
const MUTED = "#64748b";
const COBALT = "#2563eb";
const LINE = "#e2e8f0";

const styles = StyleSheet.create({
  page: { padding: 28, fontFamily: "Helvetica", fontSize: 10, color: INK },
  brand: { fontFamily: "Helvetica-Bold", fontSize: 12, color: COBALT, marginBottom: 16 },
  title: { fontFamily: "Helvetica-Bold", fontSize: 18, marginBottom: 6 },
  line: { color: MUTED, marginBottom: 2 },
  card: { marginTop: 16, padding: 16, borderWidth: 1, borderColor: LINE, borderRadius: 8, alignItems: "center" },
  code: { fontFamily: "Courier-Bold", fontSize: 18, letterSpacing: 3, marginTop: 8 },
  tier: { fontFamily: "Helvetica-Bold", fontSize: 13, marginTop: 10 },
  details: { marginTop: 16, flexDirection: "row", justifyContent: "space-between" },
  label: { color: MUTED, fontSize: 8, textTransform: "uppercase", marginBottom: 2 },
  value: { fontFamily: "Helvetica-Bold" },
  notes: { marginTop: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: LINE, color: MUTED, fontSize: 8, gap: 3 },
});

// The built-in PDF fonts only have Windows-1252 glyphs, so anything else (emoji in a title, the ₦
// sign, unusual spaces) would print as junk. Spaces become plain spaces; the rest is dropped.
const WIN_ANSI = /[^\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g;
const pdfText = (text: string) => text.replace(/\s/g, " ").replace(WIN_ANSI, "").trim();

function TicketPage({ order, ticket, index, token }: { order: TicketsDocument; ticket: DocumentTicket; index: number; token: string }) {
  const { event } = order;
  const { size, path } = qrPath(token);
  const box = size + QR_QUIET_ZONE * 2;
  const where = event.format === "online" ? "Online event" : [event.venueName, event.address, event.city].filter(Boolean).join(", ");
  const policy = REFUND_POLICIES[order.refundPolicy];

  return (
    <Page size="A5" style={styles.page}>
      <Text style={styles.brand}>CronTicket</Text>
      <Text style={styles.title}>{pdfText(event.title)}</Text>
      <Text style={styles.line}>{pdfText(formatEventRange(event.startsAt, event.endsAt, event.timezone))}</Text>
      <Text style={styles.line}>{pdfText(where)}</Text>

      <View style={styles.card}>
        <Svg width={190} height={190} viewBox={`${-QR_QUIET_ZONE} ${-QR_QUIET_ZONE} ${box} ${box}`}>
          <Rect x={-QR_QUIET_ZONE} y={-QR_QUIET_ZONE} width={box} height={box} fill="#ffffff" />
          <Path d={path} fill="#000000" />
        </Svg>
        <Text style={styles.code}>{ticket.code}</Text>
        <Text style={styles.tier}>{pdfText(ticket.tierName)}</Text>
      </View>

      <View style={styles.details}>
        <View>
          <Text style={styles.label}>Name</Text>
          <Text style={styles.value}>{pdfText(ticket.holderName)}</Text>
        </View>
        <View>
          <Text style={styles.label}>Order</Text>
          <Text style={styles.value}>{order.reference}</Text>
        </View>
        {order.tickets.length > 1 && (
          <View>
            <Text style={styles.label}>Ticket</Text>
            <Text style={styles.value}>
              {index + 1} of {order.tickets.length}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.notes}>
        <Text>Show this QR code at the entrance. It admits one person, once. Don&apos;t share it: whoever scans it first gets in.</Text>
        {event.minAge ? <Text>{event.minAge}+ only. You may be asked for ID at the door.</Text> : null}
        <Text>
          Refund policy: {policy.title}. {policy.detail}
        </Text>
      </View>
    </Page>
  );
}

// One page per valid ticket. Rendered on demand, never stored.
export async function renderTicketsPdf(order: TicketsDocument, tokenFor: (ticket: DocumentTicket) => string) {
  const valid = order.tickets.filter((ticket) => ticket.status === "valid");
  return renderToBuffer(
    <Document title={pdfText(`${order.event.title} tickets (${order.reference})`)} author="CronTicket">
      {valid.map((ticket) => (
        <TicketPage key={ticket.id} order={order} ticket={ticket} index={order.tickets.indexOf(ticket)} token={tokenFor(ticket)} />
      ))}
    </Document>,
  );
}
