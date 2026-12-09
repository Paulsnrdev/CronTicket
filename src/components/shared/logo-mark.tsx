import { useId } from "react";

import { cn } from "@/lib/utils";

const tPath = "M6 14H26M16 14V26.5";

/** The CronTicket "CT" mark, matching src/app/icon.svg without its tile. */
export function LogoMark({ className }: { className?: string }) {
  const gapId = useId();

  return (
    <svg viewBox="4 4 24 24" fill="none" strokeLinecap="round" className={cn("size-6", className)} aria-hidden>
      {/* A mask, not a background-coloured stroke, so the gap where the T crosses the C works on any surface. */}
      <mask id={gapId}>
        <rect x="0" y="0" width="32" height="32" fill="white" />
        <path d={tPath} transform="rotate(30 16 16)" stroke="black" strokeWidth={5.4} />
      </mask>
      <path d="M22.4 9.6A9 9 0 1 0 22.4 22.4" mask={`url(#${gapId})`} strokeWidth={4} className="stroke-primary" />
      <path d={tPath} transform="rotate(30 16 16)" strokeWidth={3.4} className="stroke-highlight" />
    </svg>
  );
}
