import { TagIcon } from "lucide-react";
import Form from "next/form";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// A GET form: applying a code just reloads the checkout page with ?promo=, and the server re-prices.
// `keep` carries the page's other query values (the embed's hold key and theme) across the reload.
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
      <p className="flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2">
          <TagIcon className="size-4 text-success" aria-hidden />
          <span>
            <span className="font-mono font-semibold">{appliedCode}</span> applied
          </span>
        </span>
        <Link href={query ? `${path}?${query}` : path} className="font-medium text-primary hover:underline">
          Remove
        </Link>
      </p>
    );
  }

  return (
    <Form action={path} className="flex flex-col gap-2">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label htmlFor="promo" className="text-sm font-medium">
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
          className="uppercase placeholder:normal-case"
          placeholder="Enter code"
        />
        <Button type="submit" variant="outline">
          Apply
        </Button>
      </div>
      {error && (
        <p id="promo-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </Form>
  );
}
