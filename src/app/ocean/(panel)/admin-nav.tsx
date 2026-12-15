import { SectionNav } from "@/components/shared/section-nav";

export function AdminNav() {
  return (
    <SectionNav
      label="Admin"
      links={[
        { href: "/ocean", label: "Overview" },
        { href: "/ocean/users", label: "Users" },
        { href: "/ocean/verifications", label: "Verifications" },
        { href: "/ocean/events", label: "Events" },
        { href: "/ocean/images", label: "Images" },
        { href: "/ocean/transactions", label: "Transactions" },
        { href: "/ocean/payouts", label: "Payouts" },
        { href: "/ocean/refunds", label: "Refunds" },
        { href: "/ocean/settings", label: "Settings" },
        { href: "/ocean/audit", label: "Audit log" },
      ]}
    />
  );
}
