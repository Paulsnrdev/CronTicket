"use client";

import { useEffect } from "react";

const SELECTOR = "[data-reveal]:not([data-revealed])";
// The most a group staggers, so a fast scroll past many cards never leaves a long tail.
const MAX_STEP = 6;

// One observer for the whole app (styles in app/motion.css). Elements marked data-reveal fade in
// once, the first time they scroll into view; things that came into view together stagger in
// page order. Sections that stream in later, and new pages, are picked up as they are added.
export function RevealObserver() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;

    const io = new IntersectionObserver(
      (entries) => {
        const shown = new Set<HTMLElement>();
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          shown.add(el);
          // Items of a sideways-scrolling row (phones) sit outside their scroller, so the observer
          // never sees them. Reveal the row together: every sibling level with the screen.
          for (const sibling of el.parentElement?.children ?? []) {
            if (!(sibling instanceof HTMLElement) || !sibling.matches(SELECTOR)) continue;
            const box = sibling.getBoundingClientRect();
            if (box.top < window.innerHeight && box.bottom > 0) shown.add(sibling);
          }
        }
        const ordered = [...shown].sort((a, b) =>
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
        );
        ordered.forEach((el, i) => {
          el.style.setProperty("--i", String(Math.min(i, MAX_STEP)));
          el.setAttribute("data-revealed", "");
          io.unobserve(el);
        });
      },
      // Wait until the element is a little way up from the bottom edge, so the reveal is seen.
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );

    // Whatever is on screen when the app arms was already painted by the server: leave it be,
    // so nothing visible blinks out and back in.
    for (const el of document.querySelectorAll<HTMLElement>(SELECTOR)) {
      const box = el.getBoundingClientRect();
      if (box.top < window.innerHeight && box.bottom > 0) el.setAttribute("data-revealed", "");
      else io.observe(el);
    }
    root.setAttribute("data-motion", "");

    const mo = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.matches(SELECTOR)) io.observe(node);
          node.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => io.observe(el));
        }
        // Stop watching what left the page (filtered-out results, old pages), so it can be freed.
        for (const node of mutation.removedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          if (node.matches(SELECTOR)) io.unobserve(node);
          node.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => io.unobserve(el));
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      io.disconnect();
      root.removeAttribute("data-motion");
    };
  }, []);

  return null;
}
