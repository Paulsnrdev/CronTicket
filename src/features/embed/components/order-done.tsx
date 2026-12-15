import { CircleCheckIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

// The embed's last step. The tickets open in a new tab: the frame is too small to show them, and
// the order link shouldn't load inside someone else's page.
export function OrderDone({ reference, accessKey }: { reference: string; accessKey: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-6 text-center">
      <CircleCheckIcon className="size-10 text-primary" aria-hidden />
      <h2 className="text-2xl font-bold">You&apos;re going!</h2>
      <p className="text-sm text-muted-foreground">
        Order <span className="font-mono font-semibold text-foreground">{reference}</span>. We&apos;ve emailed your tickets, with a
        link to open them any time.
      </p>
      <Button asChild>
        <a href={`/orders/${reference}?key=${encodeURIComponent(accessKey)}`} target="_blank" rel="noopener">
          View your tickets
        </a>
      </Button>
    </div>
  );
}
