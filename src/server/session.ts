import "server-only";

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import { decideAreaAccess, isRole, type Area, type Role } from "@/server/access";
import { getAuth } from "@/server/auth";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: Role;
};

// The only way app code reads the session. Reads cookies, so callers must sit inside <Suspense>.
// Cached per request, so layouts, pages and actions share one lookup.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Read the request first: during a build prerender this postpones the work to request time,
  // before getAuth() would try to load env vars that the build doesn't have.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;

  const { user } = session;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    role: isRole(user.role) ? user.role : "attendee",
  };
});

// Gate for a signed-in area: returns the user, or redirects / 404s per decideAreaAccess.
export async function requireArea(area: Area): Promise<CurrentUser> {
  const user = await getCurrentUser();
  const decision = decideAreaAccess(user, area);

  if (decision === "sign-in") redirect("/login");
  if (decision === "organizer-onboarding") redirect("/organizer/onboarding");
  if (decision === "not-found" || !user) notFound();
  return user;
}
