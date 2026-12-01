import { describe, expect, it } from "vitest";

import { slugify } from "./slug";

describe("slugify", () => {
  it("lowercases and joins words with hyphens", () => {
    expect(slugify("Lagos Live! Afrobeats Night")).toBe("lagos-live-afrobeats-night");
  });

  it("folds accents and drops symbols", () => {
    expect(slugify("  Café & Crème — Ọ̀yọ́ ")).toBe("cafe-creme-oyo");
  });

  it("caps the length without a trailing hyphen", () => {
    const slug = slugify("a ".repeat(100));
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("returns an empty string when nothing usable remains", () => {
    expect(slugify("!!!")).toBe("");
  });
});
