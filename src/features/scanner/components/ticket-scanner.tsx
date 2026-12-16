"use client";

import type { Html5Qrcode } from "html5-qrcode";
import { ArrowLeftIcon, CircleCheckBigIcon, CircleXIcon, LoaderCircleIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Ticket = { holderName: string; tierName: string; code: string };

// ScanResult from the server, with dates as JSON strings.
type ScanResult =
  | { result: "admitted"; ticket: Ticket; checkedInAt: string }
  | { result: "already_used"; ticket: Ticket; checkedInAt: string; checkedInBy: string | null }
  | { result: "cancelled"; ticket: Ticket; reason: string }
  | { result: "wrong_event"; eventTitle: string }
  | { result: "invalid"; reason: string };

type View = { kind: "ready" } | { kind: "checking" } | { kind: "result"; scan: ScanResult } | { kind: "error"; message: string };

type Scan = { method: "qr"; token: string } | { method: "manual"; code: string };

const READER_ID = "ticket-reader";
// The same QR held in front of the camera is read many times a second: ignore repeats for a while.
const REPEAT_MS = 4000;
const ADMITTED_PAUSE_MS = 1800;

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" });

const buzz = (ok: boolean) => navigator.vibrate?.(ok ? 80 : [200, 100, 200]);

type Stats = { total: number; checkedIn: number };

export function TicketScanner({ eventId, eventTitle, initialStats }: { eventId: string; eventTitle: string; initialStats: Stats }) {
  const [view, setView] = useState<View>({ kind: "ready" });
  const [camera, setCamera] = useState<"starting" | "on" | "off">("starting");
  const [stats, setStats] = useState<Stats>(initialStats);
  const [code, setCode] = useState("");
  const reader = useRef<Html5Qrcode | null>(null);
  const busy = useRef(false);
  const lastRead = useRef<{ token: string; at: number } | null>(null);
  const onRead = useRef<(token: string) => void>(() => {});

  const loadStats = useCallback(async () => {
    try {
      const response = await fetch(`/api/v1/scan/${eventId}/stats`, { cache: "no-store" });
      if (response.ok) setStats((await response.json()).data);
    } catch {
      // Offline for a moment: keep the last count.
    }
  }, [eventId]);

  const pauseCamera = () => {
    try {
      if (reader.current?.isScanning) reader.current.pause(true);
    } catch {
      // Already paused.
    }
  };

  const submit = useCallback(
    async (scan: Scan) => {
      busy.current = true;
      pauseCamera();
      setView({ kind: "checking" });
      try {
        const response = await fetch("/api/v1/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId, ...scan }),
        });
        const body = await response.json();
        if (!response.ok) {
          buzz(false);
          setView({ kind: "error", message: body.error?.message ?? "Something went wrong. Try again." });
          return;
        }
        const result = body.data as ScanResult;
        buzz(result.result === "admitted");
        setView({ kind: "result", scan: result });
        if (scan.method === "manual") setCode("");
      } catch {
        buzz(false);
        setView({ kind: "error", message: "No connection. This ticket was not checked in. Try again when you're back online." });
      } finally {
        void loadStats();
      }
    },
    [eventId, loadStats],
  );

  const next = useCallback(() => {
    busy.current = false;
    setView({ kind: "ready" });
    try {
      reader.current?.resume();
    } catch {
      // Not paused (camera off): nothing to resume.
    }
  }, []);

  useEffect(() => {
    onRead.current = (token: string) => {
      const now = Date.now();
      if (busy.current) return;
      if (lastRead.current && lastRead.current.token === token && now - lastRead.current.at < REPEAT_MS) return;
      lastRead.current = { token, at: now };
      void submit({ method: "qr", token });
    };
  }, [submit]);

  // Admitted: show it briefly, then carry on. Anything else waits for "Scan next".
  useEffect(() => {
    if (view.kind !== "result" || view.scan.result !== "admitted") return;
    const timer = setTimeout(next, ADMITTED_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [view, next]);

  // The camera library is loaded on demand: it's large, and many phones on the door are on slow data.
  useEffect(() => {
    let cancelled = false;
    let instance: Html5Qrcode | null = null;
    (async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
        if (cancelled) return;
        instance = new Html5Qrcode(READER_ID, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
        reader.current = instance;
        await instance.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: (width, height) => {
              const side = Math.floor(Math.min(width, height) * 0.7);
              return { width: side, height: side };
            },
          },
          (text) => onRead.current(text),
          () => {},
        );
        if (!cancelled) setCamera("on");
      } catch {
        if (!cancelled) setCamera("off");
      }
    })();
    return () => {
      cancelled = true;
      reader.current = null;
      if (instance?.isScanning) {
        const stopping = instance;
        stopping
          .stop()
          .then(() => stopping.clear())
          .catch(() => {});
      }
    };
  }, []);

  // Keep the screen on while scanning; the lock is dropped whenever the tab is hidden, so take it again.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try {
        if (document.visibilityState === "visible" && "wakeLock" in navigator) lock = await navigator.wakeLock.request("screen");
      } catch {
        // Not allowed (battery saver, old browser): the scanner still works.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, []);

  // Other gates check people in too: keep the counter current.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void loadStats();
    }, 20_000);
    return () => clearInterval(timer);
  }, [loadStats]);

  function onManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || code.trim() === "") return;
    void submit({ method: "manual", code });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex w-full max-w-md items-center gap-3 px-4 py-3">
          <Link href="/scan" className="-m-2 rounded-md p-2 hover:bg-muted" aria-label="Back to your events">
            <ArrowLeftIcon className="size-5" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{eventTitle}</p>
            <p className="text-xs text-muted-foreground">Scanning tickets</p>
          </div>
          <p className="shrink-0 text-right text-sm tabular-nums" aria-live="polite">
            <span className="text-lg font-bold">{stats.checkedIn.toLocaleString("en-NG")}</span>
            <span className="text-muted-foreground"> / {stats.total.toLocaleString("en-NG")} in</span>
          </p>
        </div>
        <div className="h-1 bg-muted" aria-hidden>
          <div className="h-full bg-primary transition-[width]" style={{ width: `${stats.total > 0 ? Math.min(100, (stats.checkedIn / stats.total) * 100) : 0}%` }} />
        </div>
      </header>

      <div className="relative mx-auto w-full max-w-md flex-1">
        {/* html5-qrcode fills this with the video; its height follows the camera's shape. */}
        <div id={READER_ID} className="w-full overflow-hidden bg-black" />
        {camera !== "on" && view.kind === "ready" && (
          <div className="absolute inset-x-0 top-0 z-10 flex aspect-square flex-col items-center justify-center gap-2 bg-muted p-6 text-center">
            {camera === "starting" ? (
              <>
                <LoaderCircleIcon className="size-8 animate-spin text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">Starting the camera…</p>
              </>
            ) : (
              <>
                <TriangleAlertIcon className="size-8 text-muted-foreground" aria-hidden />
                <p className="font-medium">Camera unavailable</p>
                <p className="text-sm text-muted-foreground">
                  Allow camera access for this site in your browser settings and reload, or type ticket codes below.
                </p>
              </>
            )}
          </div>
        )}
        {view.kind !== "ready" && <ResultPanel view={view} onNext={next} />}
      </div>

      <form onSubmit={onManual} className="sticky bottom-0 mx-auto flex w-full max-w-md flex-col gap-2 border-t bg-background p-4">
        <Label htmlFor="ticket-code">QR code won&apos;t scan? Type the ticket code</Label>
        <div className="flex gap-2">
          <Input
            id="ticket-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="7K4M9XQ2"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            className="h-12 font-mono text-lg uppercase"
          />
          <Button type="submit" size="lg" className="h-12" disabled={view.kind === "checking"}>
            Check
          </Button>
        </div>
      </form>
    </div>
  );
}

function ResultPanel({ view, onNext }: { view: Exclude<View, { kind: "ready" }>; onNext: () => void }) {
  if (view.kind === "checking") {
    return (
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/95" role="status">
        <LoaderCircleIcon className="size-10 animate-spin text-primary" aria-hidden />
        <p className="text-lg font-medium">Checking…</p>
      </div>
    );
  }

  const admitted = view.kind === "result" && view.scan.result === "admitted";
  const { heading, lines, ticket } = describe(view);
  const Icon = admitted ? CircleCheckBigIcon : CircleXIcon;

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-background" role="status" aria-live="assertive">
      {/* White on these fills passes for large text only, so the band holds just the big heading. */}
      <div className={cn("flex items-center gap-3 px-5 py-6 text-white", admitted ? "bg-success" : "bg-destructive")}>
        <Icon className="size-10 shrink-0" aria-hidden />
        <p className="text-3xl font-bold">{heading}</p>
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">
        {ticket && (
          <div className="flex flex-col gap-1 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
            <p className="text-2xl font-bold break-words">{ticket.holderName}</p>
            <p className="text-lg">{ticket.tierName}</p>
            <p className="font-mono text-sm text-muted-foreground">{ticket.code}</p>
          </div>
        )}
        {lines.map((line) => (
          <p key={line} className="text-base">
            {line}
          </p>
        ))}
        <Button size="lg" className="mt-auto h-14 text-lg" variant={admitted ? "outline" : "default"} onClick={onNext} autoFocus={!admitted}>
          Scan next
        </Button>
      </div>
    </div>
  );
}

function describe(view: Exclude<View, { kind: "ready" | "checking" }>): { heading: string; lines: string[]; ticket?: Ticket } {
  if (view.kind === "error") return { heading: "Not checked", lines: [view.message] };
  const { scan } = view;
  switch (scan.result) {
    case "admitted":
      return { heading: "Admitted", lines: [], ticket: scan.ticket };
    case "already_used":
      return {
        heading: "Already used",
        lines: [`Checked in at ${time(scan.checkedInAt)}${scan.checkedInBy ? ` by ${scan.checkedInBy}` : ""}.`],
        ticket: scan.ticket,
      };
    case "cancelled":
      return { heading: "Not valid", lines: [scan.reason], ticket: scan.ticket };
    case "wrong_event":
      return { heading: "Wrong event", lines: [`This ticket is for ${scan.eventTitle}.`] };
    case "invalid":
      return { heading: "Invalid ticket", lines: [scan.reason] };
  }
}
