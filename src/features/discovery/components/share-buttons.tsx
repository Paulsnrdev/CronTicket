"use client";

import { CopyIcon, Share2Icon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

const noSubscription = () => () => {};

// WhatsApp first: it's how most event links travel in Nigeria. The links work without
// JavaScript; "Share" (the phone's share sheet) and "Copy link" need it.
export function ShareButtons({ url, title }: { url: string; title: string }) {
  const text = `${title} on CronTicket`;
  // Known only in the browser; false on the server so both render the same HTML.
  const canShare = useSyncExternalStore(noSubscription, () => "share" in navigator, () => false);
  const links = [
    { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${text}: ${url}`)}` },
    { label: "X", href: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}` },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
  ];

  async function share() {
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
      {canShare && (
        <Button variant="outline" size="sm" onClick={share}>
          <Share2Icon aria-hidden />
          Share
        </Button>
      )}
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
