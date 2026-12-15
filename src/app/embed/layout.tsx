import type { Metadata } from "next";

import { FrameSizer } from "@/features/embed/components/frame-sizer";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = { title: "Tickets", robots: { index: false, follow: false } };

// The organizer picks the theme with ?theme=light|dark (anything else follows the device). This
// runs before the frame paints, and stores the choice where the theme switcher reads it, so the
// page doesn't flash or flip back when it hydrates. It is a fixed string: nothing from the URL is
// written into the page.
const THEME_SCRIPT = `(function(){var t=new URLSearchParams(location.search).get("theme");var v=t==="light"||t==="dark"?t:"system";var d=v==="system"?matchMedia("(prefers-color-scheme: dark)").matches:v==="dark";var c=document.documentElement;c.classList.remove("light","dark");c.classList.add(d?"dark":"light");c.style.colorScheme=d?"dark":"light";try{localStorage.setItem("theme",v)}catch(e){}})();`;

// The ticket box shown inside organizers' own websites (see public/embed.js): no site header or
// footer, and the only CronTicket pages any other site may frame.
export default function EmbedLayout({ children }: LayoutProps<"/embed">) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <FrameSizer>
        <main className="flex flex-col gap-4 p-4">{children}</main>
        <p className="px-4 pb-4 text-center text-xs text-muted-foreground">
          Tickets by{" "}
          <a href={SITE_URL} target="_blank" rel="noopener" className="font-medium hover:text-foreground">
            CronTicket
          </a>
        </p>
      </FrameSizer>
    </>
  );
}
