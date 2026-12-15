// How far an upload has got. At 100% the file is sent and the server is still saving it.
export function UploadProgress({ percent, label }: { percent: number; label: string }) {
  const text = percent < 100 ? label : "Finishing…";
  return (
    <div className="flex w-full max-w-xl flex-col gap-1.5">
      <div className="flex justify-between gap-3 text-sm">
        <span>{text}</span>
        <span className="tabular-nums text-muted-foreground">{percent}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
