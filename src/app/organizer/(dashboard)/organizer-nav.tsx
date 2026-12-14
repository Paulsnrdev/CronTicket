import { SectionNav } from "@/components/shared/section-nav";

export function OrganizerNav() {
  return (
    <SectionNav
      label="Organizer"
      links={[
        { href: "/organizer", label: "Overview" },
        { href: "/organizer/events", label: "Events" },
        { href: "/organizer/wallet", label: "Wallet" },
        { href: "/organizer/profile", label: "Profile" },
      ]}
    />
  );
}
