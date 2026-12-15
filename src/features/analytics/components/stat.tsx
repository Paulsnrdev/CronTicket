// One figure in a <dl> grid: a label, the value and an optional note under it.
export function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tracking-tight tabular-nums sm:text-[1.75rem]">{value}</dd>
      {note && <dd className="-mt-1 text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}
