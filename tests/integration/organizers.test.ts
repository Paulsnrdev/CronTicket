import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { auditLogs, organizerProfiles, users } from "@/db/schema";
import { registerOrganizer } from "@/features/organizers/service";

import { createUser } from "../helpers/factories";
import { createTestDb, type TestDb } from "../helpers/test-db";

let db: TestDb;

beforeAll(async () => {
  ({ db } = await createTestDb());
});

const input = {
  displayName: "Lagos Comedy Club",
  businessName: "",
  email: "Bookings@LagosComedy.ng",
  phone: "+234 801 234 5678",
  description: "",
};

async function rejection(promise: Promise<unknown>) {
  return promise.then(
    () => null,
    (error: { code?: string }) => error.code,
  );
}

describe("registerOrganizer", () => {
  it("creates a profile, upgrades the role and records it in the audit log", async () => {
    const user = await createUser(db);

    const profile = await registerOrganizer(db, { id: user.id, emailVerified: true, role: "attendee" }, input);

    const [stored] = await db.select().from(organizerProfiles).where(eq(organizerProfiles.id, profile.id));
    const [updated] = await db.select().from(users).where(eq(users.id, user.id));
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.targetId, profile.id));

    expect(stored).toMatchObject({
      slug: "lagos-comedy-club",
      email: "bookings@lagoscomedy.ng",
      phone: "+2348012345678",
      businessName: null,
      verificationStatus: "unverified",
    });
    expect(updated.role).toBe("organizer");
    expect(audit.map((a) => a.action)).toEqual(["organizer.registered"]);
  });

  it("gives a second organizer with the same name a different slug", async () => {
    const user = await createUser(db);

    const profile = await registerOrganizer(db, { id: user.id, emailVerified: true, role: "attendee" }, input);

    expect(profile.slug).toMatch(/^lagos-comedy-club-[a-z0-9]{1,4}$/);
  });

  it("refuses a second profile for the same user", async () => {
    const user = await createUser(db);
    const registrant = { id: user.id, emailVerified: true, role: "attendee" as const };
    await registerOrganizer(db, registrant, { ...input, displayName: "First Try" });

    expect(await rejection(registerOrganizer(db, registrant, { ...input, displayName: "Second Try" }))).toBe(
      "CONFLICT",
    );
  });

  it("requires a confirmed email", async () => {
    const user = await createUser(db);

    expect(
      await rejection(registerOrganizer(db, { id: user.id, emailVerified: false, role: "attendee" }, input)),
    ).toBe("FORBIDDEN");
  });

  it("refuses admin accounts and leaves their role alone", async () => {
    const user = await createUser(db);

    expect(
      await rejection(registerOrganizer(db, { id: user.id, emailVerified: true, role: "admin" }, input)),
    ).toBe("FORBIDDEN");
    const [unchanged] = await db.select().from(users).where(eq(users.id, user.id));
    expect(unchanged.role).toBe("attendee");
  });
});
