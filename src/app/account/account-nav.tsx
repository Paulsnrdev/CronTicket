import { BellIcon, HouseIcon, ReceiptTextIcon, ScanLineIcon, SettingsIcon, TicketIcon } from "lucide-react";

import { SectionNav } from "@/components/shared/section-nav";
import { UnreadCount } from "@/features/notifications/components/unread-count";

export function AccountNav({ unread, canScan }: { unread: number; canScan: boolean }) {
  return (
    <SectionNav
      label="My account"
      groups={[
        {
          title: "My account",
          links: [
            { href: "/account", label: "Overview", icon: <HouseIcon aria-hidden /> },
            { href: "/account/tickets", label: "Tickets", icon: <TicketIcon aria-hidden /> },
            { href: "/account/orders", label: "Orders", icon: <ReceiptTextIcon aria-hidden /> },
            {
              href: "/account/notifications",
              label: "Notifications",
              icon: <BellIcon aria-hidden />,
              extra: unread > 0 && <UnreadCount count={unread} />,
            },
            { href: "/account/settings", label: "Settings", icon: <SettingsIcon aria-hidden /> },
          ],
        },
        ...(canScan ? [{ title: "At the door", links: [{ href: "/scan", label: "Scan tickets", icon: <ScanLineIcon aria-hidden /> }] }] : []),
      ]}
    />
  );
}
