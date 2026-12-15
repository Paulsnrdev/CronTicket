import { MapPinIcon, SearchIcon } from "lucide-react";
import Form from "next/form";

import { Button } from "@/components/ui/button";
import { POPULAR_CITIES } from "@/lib/nigeria";

const field =
  "h-12 w-full min-w-0 bg-transparent pr-3 pl-10 text-base outline-none placeholder:text-muted-foreground";

// A plain GET form to /events: it works before JavaScript loads, and next/form turns it into a
// client-side navigation once it has.
export function SearchForm() {
  return (
    <Form
      action="/events"
      role="search"
      className="flex flex-col gap-1 rounded-lg border border-foreground/15 bg-card p-1.5 shadow-[0_1px_0_rgb(0_0_0/0.04),0_12px_32px_-12px_rgb(22_20_15/0.18)] focus-within:border-foreground/40 sm:flex-row sm:items-center sm:gap-0"
    >
      <div className="relative flex-1">
        <label htmlFor="hero-q" className="sr-only">
          Search events
        </label>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input id="hero-q" name="q" type="search" placeholder="Artists, events or venues" className={field} />
      </div>
      <div className="relative border-t sm:w-52 sm:border-t-0 sm:border-l">
        <label htmlFor="hero-city" className="sr-only">
          City
        </label>
        <MapPinIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="hero-city"
          name="city"
          list="hero-cities"
          placeholder="Any city"
          autoComplete="address-level2"
          className={field}
        />
        <datalist id="hero-cities">
          {POPULAR_CITIES.map((city) => (
            <option key={city} value={city} />
          ))}
        </datalist>
      </div>
      <Button type="submit" size="lg" className="sm:ml-1.5">
        Find events
      </Button>
    </Form>
  );
}
