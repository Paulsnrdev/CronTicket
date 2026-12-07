// Who may enter each signed-in area. Kept free of Next.js imports so every rule is unit-tested.
export const ROLES = ["attendee", "organizer", "admin"] as const;
export type Role = (typeof ROLES)[number];

export type Area = "account" | "organizer" | "admin";
export type AreaDecision = "allow" | "sign-in" | "organizer-onboarding" | "not-found";

export function isRole(value: unknown): value is Role {
  return ROLES.includes(value as Role);
}

export function decideAreaAccess(user: { role: Role } | null, area: Area): AreaDecision {
  // 404 rather than a login redirect, so signed-out probes can't tell /ocean apart from /admin.
  if (!user) return area === "admin" ? "not-found" : "sign-in";

  switch (area) {
    case "account":
      return "allow";
    case "organizer":
      if (user.role === "organizer") return "allow";
      // Admins run the platform from /ocean and can't also be organizers.
      return user.role === "attendee" ? "organizer-onboarding" : "not-found";
    case "admin":
      // 404 rather than 403, so the admin area's existence isn't confirmed.
      return user.role === "admin" ? "allow" : "not-found";
  }
}
