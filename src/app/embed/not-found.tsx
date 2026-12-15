import { SITE_URL } from "@/lib/site";

// Inside an organizer's site, so no CronTicket header: just why there's nothing to buy.
export default function EmbedNotFound() {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center">
      <h1 className="text-xl font-bold">Tickets aren&apos;t available here</h1>
      <p className="text-sm text-muted-foreground">
        This event isn&apos;t on sale, or the link has expired.{" "}
        <a href={SITE_URL} target="_blank" rel="noopener" className="font-medium text-primary hover:underline">
          Find events on CronTicket
        </a>
      </p>
    </div>
  );
}
