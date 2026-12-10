import "server-only";

import { fail } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

import { getOrganizerProfileForUser } from "./queries";

// The organizer acting in a server action, from the session. What they act on is always scoped
// by this profile id, never by an owner sent in the request. A failed Result means "not allowed".
export async function currentOrganizer() {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHENTICATED", "Sign in to continue.");
  if (user.role !== "organizer") return fail("FORBIDDEN", "Only organizers can manage events.");
  const profile = await getOrganizerProfileForUser(user.id);
  if (!profile) return fail("FORBIDDEN", "Only organizers can manage events.");
  return { user, organizerId: profile.id };
}
