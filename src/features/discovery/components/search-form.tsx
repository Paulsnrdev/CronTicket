import { MapPinIcon, SearchIcon } from "lucide-react";
import Form from "next/form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { POPULAR_CITIES } from "@/lib/nigeria";

// A plain GET form to /events: it works before JavaScript loads, and next/form turns it into a
// client-side navigation once it has.
export function SearchForm() {
  return (
    <Form
      action="/events"
      role="search"
      className="flex flex-col gap-2 rounded-2xl bg-card p-2 shadow-lg ring-1 ring-foreground/10 sm:flex-row"
    >
      <div className="relative flex-1">
        <label htmlFor="hero-q" className="sr-only">
          Search events
        </label>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input id="hero-q" name="q" placeholder="Search events, artists or venues" className="h-11 border-0 pl-9 shadow-none" />
      </div>
      <div className="relative sm:w-48">
        <label htmlFor="hero-city" className="sr-only">
          City
        </label>
        <MapPinIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id="hero-city"
          name="city"
          list="hero-cities"
          placeholder="Any city"
          autoComplete="address-level2"
          className="h-11 border-0 pl-9 shadow-none"
        />
        <datalist id="hero-cities">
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
