"use client";

import { CopyIcon, Share2Icon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

// WhatsApp first: it's how most event links travel in Nigeria. The links work without
// JavaScript; "Share" and "Copy link" need it. "Share" is always shown, so the row doesn't
// rewrap (and push the page down) once the browser says whether it has a share sheet.
export function ShareButtons({ url, title }: { url: string; title: string }) {
  const text = `${title} on CronTicket`;
  const links = [
    { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${text}: ${url}`)}` },
    { label: "X", href: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}` },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
  ];

  // The phone's share sheet, or the link copied where there isn't one.
  async function share() {
    if (!("share" in navigator)) return copy();
    try {
      await navigator.share({ title: text, url });
    } catch {
      // Closing the share sheet rejects too; nothing to report.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied.");
    } catch {
      toast.error("Couldn't copy the link. Copy it from the address bar instead.");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium">Share:</span>
      <Button variant="outline" size="sm" onClick={share}>
        <Share2Icon aria-hidden />
        Share
      </Button>
      {links.map((link) => (
        <Button key={link.label} variant="outline" size="sm" asChild>
          <a href={link.href} target="_blank" rel="noopener noreferrer">
            {link.label}
          </a>
        </Button>
      ))}
      <Button variant="outline" size="sm" onClick={copy}>
        <CopyIcon aria-hidden />
        Copy link
      </Button>
    </div>
  );
}
