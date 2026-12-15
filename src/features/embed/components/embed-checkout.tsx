"use client";

import { HourglassIcon, LockIcon } from "lucide-react";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";

import { FormAlert } from "@/components/shared/form-alert";
import { Button } from "@/components/ui/button";
import { BuyerFields, PaystackNote } from "@/features/checkout/components/checkout-form";

import { startEmbedCheckoutAction, type StartedOrder } from "../actions";
import { OrderDone } from "./order-done";

type Props = {
  reservationId: string;
  holdKey: string;
  promoCode: string | null;
  payLabel: string;
  free: boolean;
  // The embed's ticket list, for starting again.
  eventHref: string;
};

const POLL_MS = 3000;
const EMPTY = { buyerName: "", buyerEmail: "", buyerPhone: "" };

// The embed's checkout: buyer details, then Paystack in a new tab while this frame waits for the
// payment to be confirmed (by the webhook, or the result page the buyer lands on).
export function EmbedCheckout({ reservationId, holdKey, promoCode, payLabel, free, eventHref }: Props) {
  const [state, formAction, pending] = useActionState(startEmbedCheckoutAction, null);
  const [editing, setEditing] = useState(false);
  const tab = useRef<Window | null>(null);
  const order = state?.result.ok && !editing ? state.result.data : null;
  const status = useOrderStatus(order);
  const error = state && !state.result.ok ? state.result.error : null;

  // A tab can only be opened during the click, before the server has the payment page ready, so
  // it opens blank and is sent on (or closed) once the action answers.
  useEffect(() => {
    const opened = tab.current;
    tab.current = null;
    if (!opened) return;
    if (state?.result.ok && state.result.data.paymentUrl) opened.location.replace(state.result.data.paymentUrl);
    else opened.close();
  }, [state]);

  function openTab() {
    setEditing(false);
    if (free) return;
    const opened = window.open("", "_blank");
    if (opened) {
      // Paystack's page gets no handle back to this frame.
      opened.opener = null;
      opened.document.title = "Opening Paystack…";
      opened.document.body.textContent = "Opening Paystack's secure payment page…";
    }
    tab.current = opened;
  }

  if (order) {
    if (status === "paid") return <OrderDone reference={order.reference} accessKey={order.key} />;
    if (status === "expired" || status === "failed") {
      return (
        <Waiting title="This hold has ended">
          <p>No payment was completed in time, so the tickets were released. They may still be available.</p>
          <Button asChild>
            <a href={eventHref}>Choose tickets again</a>
          </Button>
        </Waiting>
      );
    }
    if (status) {
      return (
        <Waiting title="We're checking your payment">
          <p>
            Keep your order reference, <span className="font-mono font-semibold text-foreground">{order.reference}</span>. We&apos;ll
            email you as soon as it&apos;s settled.
          </p>
        </Waiting>
      );
    }
    return (
      <Waiting title={order.paymentUrl ? "Finish paying in the new tab" : "Booking your tickets…"}>
        {order.paymentUrl && (
          <>
            <p>Your tickets appear here as soon as Paystack confirms the payment.</p>
            <Button asChild>
              <a href={order.paymentUrl} target="_blank" rel="noopener noreferrer">
                <LockIcon aria-hidden />
                Open the payment page
              </a>
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(true)}>
              Change your details
            </Button>
          </>
        )}
      </Waiting>
    );
  }

  return (
    <form action={formAction} onSubmit={openTab} className="flex flex-col gap-5">
      <input type="hidden" name="reservationId" value={reservationId} />
      <input type="hidden" name="key" value={holdKey} />
      {promoCode && <input type="hidden" name="promoCode" value={promoCode} />}
      <FormAlert message={error?.message ?? null} />
      <BuyerFields fields={error?.fields} values={state?.values} defaults={EMPTY} />

      <Button type="submit" size="lg" className="h-11" disabled={pending}>
        {!free && <LockIcon aria-hidden />}
        {pending ? (free ? "Booking…" : "Opening secure payment…") : payLabel}
      </Button>
      {!free && <PaystackNote />}
    </form>
  );
}

function Waiting({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-6 text-center text-sm text-muted-foreground">
      <HourglassIcon className="size-10 text-primary" aria-hidden />
      <h2 className="text-2xl font-bold text-foreground">{title}</h2>
      {children}
    </div>
  );
}

// Asks every few seconds until the order leaves "pending", skipping while the frame isn't visible
// (the buyer is on Paystack's tab), so a returning buyer sees the result within a few seconds.
function useOrderStatus(order: StartedOrder | null): string | null {
  const [found, setFound] = useState<{ reference: string; status: string } | null>(null);
  const reference = order?.reference;
  const key = order?.key;

  useEffect(() => {
    if (!reference || !key) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      let status: string | null = null;
      if (document.visibilityState === "visible") {
        try {
          const response = await fetch(`/api/v1/orders/${reference}/status?key=${encodeURIComponent(key)}`, { cache: "no-store" });
          if (response.ok) status = ((await response.json()) as { data: { status: string } }).data.status;
        } catch {
          // Offline for a moment: ask again on the next tick.
        }
      }
      if (stopped) return;
      if (status) setFound({ reference, status });
      if (!status || status === "pending") timer = setTimeout(check, POLL_MS);
    };
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [reference, key]);

  return found && found.reference === reference && found.status !== "pending" ? found.status : null;
}
