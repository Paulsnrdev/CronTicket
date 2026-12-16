import { MapPinIcon, SearchIcon } from "lucide-react";
import Form from "next/form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { POPULAR_CITIES } from "@/lib/nigeria";

type SearchFormProps = {
  // The current search, on the explore page.
  defaults?: { q?: string; city?: string };
  // The other filters in force, carried across a new search so it narrows the same results.
  keep?: Record<string, string>;
  idPrefix?: string;
};

// A plain GET form to /events: it works before JavaScript loads, and next/form turns it into a
// client-side navigation once it has.
export function SearchForm({ defaults = {}, keep = {}, idPrefix = "hero" }: SearchFormProps) {
  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <Form
      action="/events"
      role="search"
      className="flex flex-col gap-2 rounded-2xl bg-card p-2 shadow-lg ring-1 ring-foreground/10 sm:flex-row"
    >
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="relative flex-1">
        <label htmlFor={id("q")} className="sr-only">
          Search events
        </label>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id={id("q")}
          name="q"
          type="search"
          defaultValue={defaults.q}
          placeholder="Events, artists or venues"
          className="h-11 border-0 pl-9 shadow-none"
        />
      </div>
      <div className="relative sm:w-40">
        <label htmlFor={id("city")} className="sr-only">
          City
        </label>
        <MapPinIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id={id("city")}
          name="city"
          list={id("cities")}
          defaultValue={defaults.city}
          placeholder="Any city"
          autoComplete="address-level2"
          className="h-11 border-0 pl-9 shadow-none"
        />
        <datalist id={id("cities")}>
          {POPULAR_CITIES.map((city) => (
            <option key={city} value={city} />
          ))}
        </datalist>
      </div>
      <Button type="submit" size="lg" className="h-11 px-6">
        Find events
      </Button>
    </Form>
  );
}
