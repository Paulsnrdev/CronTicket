import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { AppError } from "@/lib/errors";
import { slugify, slugSuffix } from "@/lib/slug";
import type { Role } from "@/server/access";

import type { OrganizerRegistrationInput } from "./schemas";

const { auditLogs, organizerProfiles, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type Registrant = { id: string; emailVerified: boolean; role: Role };

async function availableSlug(db: Db, name: string): Promise<string> {
  const base = slugify(name) || "organizer";
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${slugSuffix()}`;
    const [taken] = await db
      .select({ id: organizerProfiles.id })
      .from(organizerProfiles)
      .where(eq(organizerProfiles.slug, candidate))
      .limit(1);
    if (!taken) return candidate;
  }
  throw new AppError("CONFLICT", "Couldn't create a unique profile link. Try a different name.");
}

// Turns a verified attendee into an organizer: creates the profile and upgrades the role together.
// The profile starts "unverified"; admins verify organizers before they can be paid out.
export async function registerOrganizer(db: Db, user: Registrant, input: OrganizerRegistrationInput) {
  if (user.role === "admin") {
    throw new AppError("FORBIDDEN", "Admin accounts can't register as organizers. Use a separate account.");
  }
  if (!user.emailVerified) {
    throw new AppError("FORBIDDEN", "Confirm your email address before registering as an organizer.");
  }

  return db.transaction(async (tx) => {
    const slug = await availableSlug(tx, input.displayName);
    const [profile] = await tx
      .insert(organizerProfiles)
      .values({
        userId: user.id,
        slug,
        displayName: input.displayName,
        businessName: input.businessName || null,
        email: input.email.toLowerCase(),
        phone: input.phone.replace(/\s+/g, ""),
        description: input.description || null,
      })
      // user_id is unique: a second registration (even a concurrent one) inserts nothing.
      .onConflictDoNothing({ target: organizerProfiles.userId })
      .returning({ id: organizerProfiles.id, slug: organizerProfiles.slug });

    if (!profile) throw new AppError("CONFLICT", "You already have an organizer profile.");

    await tx.update(users).set({ role: "organizer" }).where(eq(users.id, user.id));
    await tx.insert(auditLogs).values({
      actorId: user.id,
      action: "organizer.registered",
      targetType: "organizer_profile",
      targetId: profile.id,
    });
    return profile;
  });
}
