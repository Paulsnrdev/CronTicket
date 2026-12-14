import { and, asc, count, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "@/db/schema";
import { notify } from "@/features/notifications/service";
import { verificationDecisionMessage, type EmailMessage } from "@/lib/email/templates";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

const { auditLogs, events, organizerProfiles, organizerVerifications, users } = schema;

type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const QUEUE_LIMIT = 50;

// Submissions waiting for an admin, oldest first, with what helps judge them.
export async function listPendingVerifications(db: Db) {
  const eventCount = db.select({ organizerId: events.organizerId, n: count().as("n") }).from(events).groupBy(events.organizerId).as("event_count");
  return db
    .select({
      id: organizerVerifications.id,
      documents: organizerVerifications.documents,
      submittedAt: organizerVerifications.createdAt,
      organizer: {
        id: organizerProfiles.id,
        displayName: organizerProfiles.displayName,
        businessName: organizerProfiles.businessName,
        email: organizerProfiles.email,
        phone: organizerProfiles.phone,
        slug: organizerProfiles.slug,
      },
      user: { id: users.id, name: users.name, emailVerified: users.emailVerified, createdAt: users.createdAt },
      events: eventCount.n,
    })
    .from(organizerVerifications)
    .innerJoin(organizerProfiles, eq(organizerProfiles.id, organizerVerifications.organizerId))
    .innerJoin(users, eq(users.id, organizerProfiles.userId))
    .leftJoin(eventCount, eq(eventCount.organizerId, organizerProfiles.id))
    .where(eq(organizerVerifications.status, "pending"))
    .orderBy(asc(organizerVerifications.createdAt))
    .limit(QUEUE_LIMIT);
}

// One page of one submitted document, for the admin-only image route.
export async function findDocument(db: Db, verificationId: string, index: number, page: number) {
  const [verification] = await db.select({ documents: organizerVerifications.documents }).from(organizerVerifications).where(eq(organizerVerifications.id, verificationId));
  const document = verification?.documents[index];
  if (!document || page < 1 || page > document.pages) return null;
  return document;
}

export type VerificationDecisionDeps = { send: (message: EmailMessage) => Promise<void>; appUrl: string };

type Decision = { approved: true } | { approved: false; reason: string };

// Approves or rejects a pending submission. Approval is what opens payouts to the organizer.
export async function decideVerification(db: Db, deps: VerificationDecisionDeps, actorId: string, verificationId: string, decision: Decision, now: Date) {
  const reason = decision.approved ? null : decision.reason;
  const organizer = await db.transaction(async (tx) => {
    const [verification] = await tx
      .update(organizerVerifications)
      .set({ status: decision.approved ? "approved" : "rejected", reviewedBy: actorId, reviewedAt: now, rejectionReason: reason })
      .where(and(eq(organizerVerifications.id, verificationId), eq(organizerVerifications.status, "pending")))
      .returning({ organizerId: organizerVerifications.organizerId });
    if (!verification) throw new AppError("CONFLICT", "This submission has already been decided.");

    // The profile must still be waiting on this submission.
    const [profile] = await tx
      .update(organizerProfiles)
      .set(decision.approved ? { verificationStatus: "verified", verifiedAt: now } : { verificationStatus: "rejected" })
      .where(and(eq(organizerProfiles.id, verification.organizerId), eq(organizerProfiles.verificationStatus, "pending")))
      .returning({ userId: organizerProfiles.userId, slug: organizerProfiles.slug, name: organizerProfiles.displayName, email: organizerProfiles.email });
    await tx.insert(auditLogs).values({
      actorId,
      action: decision.approved ? "organizer.verified" : "organizer.verification_rejected",
      targetType: "organizer_profile",
      targetId: verification.organizerId,
      metadata: reason ? { verificationId, reason } : { verificationId },
    });
    if (!profile) throw new AppError("CONFLICT", "This organizer isn't waiting for verification any more.");
    return profile;
  });

  const link = decision.approved ? "/organizer/wallet" : "/organizer/profile#verification";
  await notify(db, organizer.userId, {
    type: "verification_update",
    title: decision.approved ? "Your organizer profile is verified" : "Your verification wasn't approved",
    body: reason ?? "You can now request payouts.",
    link,
  });
  try {
    await deps.send(verificationDecisionMessage({ to: organizer.email, name: organizer.name, approved: decision.approved, reason, url: new URL(link, deps.appUrl).toString() }));
  } catch (error) {
    logger.error("Verification decision email not sent", { verificationId, error: String(error) });
  }
  return { organizerSlug: organizer.slug };
}
