"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Tells the page around the frame how tall the content is, so embed.js can size the frame with no
// inner scrollbar. Only a height is sent, which is why any origin may receive it.
export function FrameSizer({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || window.parent === window) return;
    const observer = new ResizeObserver(() => {
      window.parent.postMessage({ type: "cronticket:resize", height: Math.ceil(element.getBoundingClientRect().height) }, "*");
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <div ref={ref}>{children}</div>;
}
