import "server-only";

import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";

import { getDb } from "@/db";
import { organizerProfiles } from "@/db/schema";
import { requireArea } from "@/server/session";

export async function getOrganizerProfileForUser(userId: string) {
  const [profile] = await getDb()
    .select({
      id: organizerProfiles.id,
      displayName: organizerProfiles.displayName,
      slug: organizerProfiles.slug,
      email: organizerProfiles.email,
      phone: organizerProfiles.phone,
      verificationStatus: organizerProfiles.verificationStatus,
      logoUrl: organizerProfiles.logoUrl,
      pendingLogoUrl: organizerProfiles.pendingLogoUrl,
    })
    .from(organizerProfiles)
    .where(eq(organizerProfiles.userId, userId))
    .limit(1);
  return profile ?? null;
}

// Gate for organizer pages: the signed-in organizer and their profile. Every event query on
// these pages is scoped by the profile id returned here.
export async function requireOrganizer() {
  const user = await requireArea("organizer");
  const profile = await getOrganizerProfileForUser(user.id);
  // An organizer role without a profile shouldn't exist; treat it as not found rather than crash.
  if (!profile) notFound();
  return { user, organizer: profile };
}
