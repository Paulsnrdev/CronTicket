import { describe, expect, it } from "vitest";

import { decideAreaAccess, type Area, type AreaDecision, type Role } from "./access";

const cases: Array<[Area, Role | null, AreaDecision]> = [
  ["account", null, "sign-in"],
  ["account", "attendee", "allow"],
  ["account", "organizer", "allow"],
  ["account", "admin", "allow"],

  ["organizer", null, "sign-in"],
  ["organizer", "organizer", "allow"],
  ["organizer", "attendee", "organizer-onboarding"],
  ["organizer", "admin", "not-found"],

  ["admin", null, "not-found"],
  ["admin", "admin", "allow"],
  ["admin", "organizer", "not-found"],
  ["admin", "attendee", "not-found"],
];

describe("decideAreaAccess", () => {
  it.each(cases)("%s area, role %s → %s", (area, role, expected) => {
    expect(decideAreaAccess(role ? { role } : null, area)).toBe(expected);
  });
});
