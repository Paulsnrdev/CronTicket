import { SiteHeader } from "@/components/shared/site-header";

// Shared chrome only. Access is checked by (dashboard)/layout.tsx and by the onboarding page itself.
export default function OrganizerLayout({ children }: LayoutProps<"/organizer">) {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      {children}
    </div>
  );
}
