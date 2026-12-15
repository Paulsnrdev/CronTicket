import type { ReactNode } from "react";

// The chart's numbers as a table, for screen readers and anyone who wants exact figures.
export function TableView({ children }: { children: ReactNode }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show as a table</summary>
      <div className="mt-3 overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-left tabular-nums [&_td]:px-4 [&_td]:py-2 [&_th]:px-4 [&_th]:py-2 [&_th]:font-medium [&_thead]:bg-muted/60 [&_th]:text-xs [&_th]:text-muted-foreground [&_tr]:border-b [&_tr:last-child]:border-0">
          {children}
        </table>
      </div>
    </details>
  );
}
