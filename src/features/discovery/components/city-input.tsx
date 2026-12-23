"use client";

import { CheckIcon, ChevronDownIcon, MapPinIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type CityInputProps = {
  id: string;
  name?: string;
  defaultValue?: string;
  placeholder?: string;
  cities: readonly string[];
};

// Replaces native <datalist> (whose arrow is invisible or unclickable in light mode and on mobile)
// with a real combobox: users can tap the chevron to browse every city or type any city name.
export function CityInput({ id, name = "city", defaultValue = "", placeholder = "Any city", cities }: CityInputProps) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const options = useMemo(() => {
    const query = value.trim().toLowerCase();
    const matched = !filtering || !query ? cities : cities.filter((city) => city.toLowerCase().includes(query));
    return query && !filtering ? ["", ...matched] : [...matched];
  }, [cities, value, filtering]);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  function openAll() {
    setFiltering(false);
    setActiveIndex(-1);
    setOpen(true);
    inputRef.current?.focus();
  }

  function toggleMenu() {
    if (open) {
      setOpen(false);
      setActiveIndex(-1);
    } else {
      openAll();
    }
  }

  function selectCity(city: string) {
    setValue(city);
    setFiltering(false);
    setActiveIndex(-1);
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(0);
      } else if (options.length > 0) {
        setActiveIndex((prev) => (prev + 1) % options.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(Math.max(options.length - 1, 0));
      } else if (options.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
      }
    } else if (event.key === "Enter" && open && activeIndex >= 0 && activeIndex < options.length) {
      event.preventDefault();
      selectCity(options[activeIndex] ?? "");
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  const normalizedValue = value.trim().toLowerCase();

  return (
    <div ref={containerRef} className="relative sm:w-44">
      <label htmlFor={id} className="sr-only">
        City
      </label>
      <MapPinIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(event) => {
          setValue(event.target.value);
          setFiltering(true);
          setActiveIndex(-1);
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        className="h-11 border-0 pr-9 pl-9 shadow-none"
      />
      <button
        type="button"
        aria-label={open ? "Hide cities" : "Show cities"}
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onMouseDown={(event) => event.preventDefault()}
        onClick={toggleMenu}
        className="absolute inset-y-0 right-0 flex w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <ChevronDownIcon className={cn("size-4 transition-transform duration-150", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Cities"
          className="absolute top-full right-0 left-0 z-50 mt-1.5 max-h-60 overflow-y-auto overscroll-contain rounded-xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10"
        >
          {options.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">No matching city — press Find events to search</li>
          ) : (
            options.map((city, index) => {
              const isClearOption = city === "";
              const label = isClearOption ? "Any city" : city;
              const selected = !isClearOption && city.toLowerCase() === normalizedValue;
              const active = index === activeIndex;
              return (
                <li
                  key={isClearOption ? "__any" : city}
                  id={`${listboxId}-opt-${index}`}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectCity(city)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm select-none",
                    active && "bg-muted text-foreground",
                    isClearOption && "text-muted-foreground",
                  )}
                >
                  <span className="truncate">{label}</span>
                  {selected && <CheckIcon className="size-4 shrink-0 text-primary" aria-hidden />}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
