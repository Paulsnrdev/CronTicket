import type { LucideIcon } from "lucide-react";

// One figure in a dashboard row. Render inside a <dl>.
export function StatCard({ label, value, detail, icon: Icon }: { label: string; value: string; detail?: string; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
      <dt className="flex items-center gap-2 text-sm text-muted-foreground">
        {Icon && <Icon className="size-4 text-primary" aria-hidden />}
        {label}
      </dt>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
      {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
    </div>
  );
}
