import type { Metadata } from "next";

import { NotFoundMessage } from "@/components/shared/not-found-message";
import { SiteFooter } from "@/components/shared/site-footer";
import { SiteHeader } from "@/components/shared/site-header";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

// Unmatched URLs, which have no layout around them but the root one.
export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="flex flex-1 flex-col">
        <NotFoundMessage />
      </main>
      <SiteFooter />
    </div>
  );
}
