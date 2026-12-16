"use client";

import {
  BadgeCheckIcon,
  CalendarDaysIcon,
  HistoryIcon,
  ImageIcon,
  LayoutDashboardIcon,
  ReceiptIcon,
  SettingsIcon,
  SendIcon,
  Undo2Icon,
  UsersIcon,
} from "lucide-react";

import { SideNav } from "@/components/shared/side-nav";

export function AdminNav() {
  return (
    <SideNav
      label="Admin"
      groups={[
        { links: [{ href: "/ocean", label: "Overview", icon: LayoutDashboardIcon }] },
        {
          title: "People",
          links: [
            { href: "/ocean/users", label: "Users", icon: UsersIcon },
            { href: "/ocean/verifications", label: "Verifications", icon: BadgeCheckIcon },
          ],
        },
        {
          title: "Content",
          links: [
            { href: "/ocean/events", label: "Events", icon: CalendarDaysIcon },
            { href: "/ocean/images", label: "Images", icon: ImageIcon },
          ],
        },
        {
          title: "Money",
          links: [
            { href: "/ocean/transactions", label: "Transactions", icon: ReceiptIcon },
            { href: "/ocean/payouts", label: "Payouts", icon: SendIcon },
            { href: "/ocean/refunds", label: "Refunds", icon: Undo2Icon },
          ],
        },
        {
          title: "System",
          links: [
            { href: "/ocean/settings", label: "Settings", icon: SettingsIcon },
            { href: "/ocean/audit", label: "Audit log", icon: HistoryIcon },
          ],
        },
      ]}
    />
  );
}
