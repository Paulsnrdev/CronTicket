import { ChevronDownIcon } from "lucide-react";
import Form from "next/form";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// A GET form: applying a code just reloads the checkout page with ?promo=, and the server re-prices.
// `keep` carries the page's other query values (the embed's hold key and theme) across the reload.
// Folded away until wanted, and open again when the code didn't apply.
export function ApplyPromoForm({
  path,
  keep = {},
  appliedCode,
  error,
}: {
  path: string;
  keep?: Record<string, string>;
  appliedCode?: string;
  error: string | null;
}) {
  if (appliedCode) {
    const query = new URLSearchParams(keep).toString();
    return (
      <p className="flex items-center justify-between gap-2 rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-foreground/10">
        <span>
          Promo code <span className="font-semibold">{appliedCode}</span> applied
        </span>
        <Link href={query ? `${path}?${query}` : path} className="font-medium text-primary hover:underline">
          Remove
        </Link>
      </p>
    );
  }

  return (
    <details open={Boolean(error)} className="group rounded-xl bg-card px-4 ring-1 ring-foreground/10">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
        Have a promo code?
        <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <Form action={path} className="flex flex-col gap-2 pb-4">
        {Object.entries(keep).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label htmlFor="promo" className="sr-only">
          Promo code
        </label>
        <div className="flex gap-2">
          <Input
            id="promo"
            name="promo"
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={32}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "promo-error" : undefined}
            className="h-10"
          />
          <Button type="submit" variant="outline" className="h-10">
            Apply
          </Button>
        </div>
        {error && (
          <p id="promo-error" role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </Form>
    </details>
  );
}
