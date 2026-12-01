import { describe, expect, it } from "vitest";

import { safeRedirectPath } from "./redirect";

describe("safeRedirectPath", () => {
  it.each([
    ["/organizer/events", "/organizer/events"],
    ["/account?tab=tickets", "/account?tab=tickets"],
  ])("keeps the same-site path %s", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([null, "", "https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"])(
    "falls back for %s",
    (input) => {
      expect(safeRedirectPath(input)).toBe("/account");
    },
  );
});
