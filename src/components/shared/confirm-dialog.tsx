"use client";

import { AlertDialog } from "radix-ui";
import { useCallback, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

type Request = { message: string; label: string; destructive: boolean; resolve: (ok: boolean) => void };

// A designed replacement for window.confirm: `if (!(await confirm("Suspend …?"))) return;`. Render
// `dialog` once in the component. Radix traps focus, starts on Cancel and closes on Escape.
export function useConfirm() {
  const [request, setRequest] = useState<Request | null>(null);

  const confirm = useCallback(
    (message: string, { label = "Confirm", destructive = true }: { label?: string; destructive?: boolean } = {}) =>
      new Promise<boolean>((resolve) => setRequest({ message, label, destructive, resolve })),
    [],
  );

  function close(ok: boolean) {
    request?.resolve(ok);
    setRequest(null);
  }

  const dialog: ReactNode = (
    <AlertDialog.Root open={request !== null} onOpenChange={(open) => !open && close(false)}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 rounded-xl border bg-card p-6 shadow-2xl data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <div className="flex flex-col gap-2">
            <AlertDialog.Title className="text-lg font-semibold">Please confirm</AlertDialog.Title>
            <AlertDialog.Description className="text-sm leading-relaxed text-muted-foreground">{request?.message}</AlertDialog.Description>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel asChild>
              <Button variant="outline">Cancel</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button variant={request?.destructive ? "destructive" : "ink"} onClick={() => close(true)}>
                {request?.label ?? "Confirm"}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );

  return { confirm, dialog };
}
