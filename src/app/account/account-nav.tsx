import { SectionNav } from "@/components/shared/section-nav";
import { UnreadCount } from "@/features/notifications/components/unread-count";

export function AccountNav({ unread, canScan }: { unread: number; canScan: boolean }) {
  return (
    <SectionNav
      label="My account"
      links={[
        { href: "/account", label: "Overview" },
        { href: "/account/tickets", label: "Tickets" },
        { href: "/account/orders", label: "Orders" },
        { href: "/account/notifications", label: "Notifications", extra: unread > 0 && <UnreadCount count={unread} /> },
        { href: "/account/settings", label: "Settings" },
        ...(canScan ? [{ href: "/scan", label: "Scan tickets" }] : []),
      ]}
    />
  );
}
