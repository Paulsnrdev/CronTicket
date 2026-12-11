import "server-only";

import { fail } from "@/lib/result";
import { getCurrentUser } from "@/server/session";

// The signed-in admin, or a failed Result for anyone else. Non-admins get NOT_FOUND, like the
// /ocean pages, so the admin actions don't confirm they exist.
export async function currentAdmin() {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHENTICATED", "Sign in to continue.");
  if (user.role !== "admin") return fail("NOT_FOUND", "Not found.");
  return { user };
}
