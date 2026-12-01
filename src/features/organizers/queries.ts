import "server-only";

import { eq } from "drizzle-orm";

import { getDb } from "@/db";
import { organizerProfiles } from "@/db/schema";

export async function getOrganizerProfileForUser(userId: string) {
  const [profile] = await getDb()
    .select({
      displayName: organizerProfiles.displayName,
      slug: organizerProfiles.slug,
      email: organizerProfiles.email,
      phone: organizerProfiles.phone,
      verificationStatus: organizerProfiles.verificationStatus,
    })
    .from(organizerProfiles)
    .where(eq(organizerProfiles.userId, userId))
    .limit(1);
  return profile ?? null;
}
