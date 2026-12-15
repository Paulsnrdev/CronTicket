import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { POPULAR_CITIES, STATES } from "@/lib/nigeria";

import { WHEN_OPTIONS, type EventFilters } from "../filters";

type FiltersFormProps = {
  filters: EventFilters;
  categories: { slug: string; name: string }[];
  // The form appears twice (mobile and desktop layouts), so ids need a prefix to stay unique.
  idPrefix: string;
};

// A GET form to /events: every filter lives in the URL, so results can be shared and bookmarked.
// Changing a filter starts again from page 1, because `page` isn't one of the fields.
export function FiltersForm({ filters, categories, idPrefix }: FiltersFormProps) {
  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <Form action="/events" className="flex flex-col gap-6">
      <Group label="Search" htmlFor={id("q")}>
        <Input id={id("q")} name="q" type="search" defaultValue={filters.q} placeholder="Event, artist or venue" />
      </Group>

      <Group label="City" htmlFor={id("city")}>
        <Input
          id={id("city")}
          name="city"
          list={id("cities")}
          defaultValue={filters.city}
          placeholder="Any city"
          autoComplete="address-level2"
        />
        <datalist id={id("cities")}>
          {POPULAR_CITIES.map((city) => (
            <option key={city} value={city} />
          ))}
        </datalist>
      </Group>

      <Group label="State" htmlFor={id("state")}>
        <NativeSelect id={id("state")} name="state" defaultValue={filters.state ?? ""}>
          <option value="">Any state</option>
          {STATES.map((state) => (
            <option key={state} value={state}>
              {state}
            </option>
          ))}
        </NativeSelect>
      </Group>

      <Group label="Category" htmlFor={id("category")}>
        <NativeSelect id={id("category")} name="category" defaultValue={filters.category ?? ""}>
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category.slug} value={category.slug}>
              {category.name}
            </option>
          ))}
        </NativeSelect>
      </Group>

      <Group label="When" htmlFor={id("when")}>
        <NativeSelect id={id("when")} name="when" defaultValue={filters.when ?? ""}>
          <option value="">Any date</option>
          {Object.entries(WHEN_OPTIONS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </Group>

      <Group label="Or a specific date" htmlFor={id("date")}>
        <Input id={id("date")} name="date" type="date" defaultValue={filters.date} />
      </Group>

      <Choice
        legend="Price"
        name="price"
        idPrefix={idPrefix}
        value={filters.price}
        options={[
          ["", "Any"],
          ["free", "Free"],
          ["paid", "Paid"],
        ]}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Ticket price (₦)</legend>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={id("min")} className="text-xs text-muted-foreground">
              From
            </Label>
            <Input id={id("min")} name="minPrice" type="number" inputMode="numeric" min={0} step={500} defaultValue={filters.minPrice} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={id("max")} className="text-xs text-muted-foreground">
              To
            </Label>
            <Input id={id("max")} name="maxPrice" type="number" inputMode="numeric" min={0} step={500} defaultValue={filters.maxPrice} />
          </div>
        </div>
      </fieldset>

      <Choice
        legend="Format"
        name="format"
        idPrefix={idPrefix}
        value={filters.format}
        options={[
          ["", "Any"],
          ["physical", "In person"],
          ["online", "Online"],
        ]}
      />

      <div className="flex items-center gap-4 border-t pt-5">
        <Button type="submit" variant="ink" className="flex-1">
          Show events
        </Button>
        <Link href="/events" className="text-sm font-medium underline underline-offset-4 hover:text-primary">
          Clear all
        </Link>
      </div>
    </Form>
  );
}

function Group({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function Choice({
  legend,
  name,
  idPrefix,
  value,
  options,
}: {
  legend: string;
  name: string;
  idPrefix: string;
  value: string | undefined;
  options: [string, string][];
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="grid auto-cols-fr grid-flow-col rounded-md border border-input bg-card p-0.5">
        {options.map(([optionValue, label]) => {
          const inputId = `${idPrefix}-${name}-${optionValue || "any"}`;
          return (
            <div key={inputId} className="flex">
              <input
                type="radio"
                id={inputId}
                name={name}
                value={optionValue}
                defaultChecked={(value ?? "") === optionValue}
                className="peer sr-only"
              />
              <label
                htmlFor={inputId}
                className="flex h-9 flex-1 cursor-pointer items-center justify-center rounded-[5px] px-3 text-sm text-muted-foreground hover:text-foreground peer-checked:bg-foreground peer-checked:font-medium peer-checked:text-background peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50"
              >
                {label}
              </label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
