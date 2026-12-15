import {
  ArrowLeftRightIcon,
  BadgeCheckIcon,
  CalendarCheckIcon,
  GaugeIcon,
  HandCoinsIcon,
  ImageIcon,
  ScrollTextIcon,
  SettingsIcon,
  ShieldIcon,
  Undo2Icon,
  UsersIcon,
} from "lucide-react";

import { SectionNav } from "@/components/shared/section-nav";

// The admin console's sidebar: grouped by the kind of work, with an ink badge so it's never
// mistaken for an organizer's or attendee's screen.
export function AdminNav() {
  return (
    <div className="flex flex-col gap-6">
      <div className="hidden items-center gap-3 rounded-lg bg-foreground px-3 py-3 text-background lg:flex">
        <ShieldIcon className="size-5 text-primary-foreground" aria-hidden />
        <div className="flex flex-col">
          <span className="text-sm font-semibold">Admin console</span>
          <span className="text-xs opacity-70">Platform operations</span>
        </div>
      </div>
      <SectionNav
        label="Admin"
        groups={[
          { links: [{ href: "/ocean", label: "Overview", icon: <GaugeIcon aria-hidden /> }] },
          {
            title: "Moderation",
            links: [
              { href: "/ocean/users", label: "Users", icon: <UsersIcon aria-hidden /> },
              { href: "/ocean/verifications", label: "Verifications", icon: <BadgeCheckIcon aria-hidden /> },
              { href: "/ocean/events", label: "Events", icon: <CalendarCheckIcon aria-hidden /> },
              { href: "/ocean/images", label: "Images", icon: <ImageIcon aria-hidden /> },
            ],
          },
          {
            title: "Money",
            links: [
              { href: "/ocean/transactions", label: "Transactions", icon: <ArrowLeftRightIcon aria-hidden /> },
              { href: "/ocean/payouts", label: "Payouts", icon: <HandCoinsIcon aria-hidden /> },
              { href: "/ocean/refunds", label: "Refunds", icon: <Undo2Icon aria-hidden /> },
            ],
          },
          {
            title: "System",
            links: [
              { href: "/ocean/settings", label: "Settings", icon: <SettingsIcon aria-hidden /> },
              { href: "/ocean/audit", label: "Audit log", icon: <ScrollTextIcon aria-hidden /> },
            ],
          },
        ]}
      />
    </div>
  );
}
