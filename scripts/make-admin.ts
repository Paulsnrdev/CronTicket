// Promote an existing account to admin: pnpm make-admin someone@example.com
// The only way to create the first admin; later admins can be promoted from the admin area.
import { loadEnvConfig } from "@next/env";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "../src/db/schema";

loadEnvConfig(process.cwd());

const email = process.argv[2]?.trim().toLowerCase();
const url = process.env.DIRECT_DATABASE_URL;

if (!email) {
  console.error("Usage: pnpm make-admin <email>");
  process.exit(1);
}
if (!url) {
  console.error("DIRECT_DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  process.exit(1);
}

const client = postgres(url, { max: 1 });
const db = drizzle({ client, schema, casing: "snake_case" });

// No top-level await: tsx compiles these scripts as CommonJS because package.json has no "type".
async function main(email: string) {
  try {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    const [organizer] = user
      ? await db.select().from(schema.organizerProfiles).where(eq(schema.organizerProfiles.userId, user.id))
      : [];

    if (!user) {
      console.error(`No account with email ${email}. Register it first, then run this again.`);
      process.exitCode = 1;
    } else if (organizer) {
      console.error(`${email} is an organizer. Admins must use a separate account.`);
      process.exitCode = 1;
    } else if (user.role === "admin") {
      console.log(`${email} is already an admin.`);
    } else {
      await db.transaction(async (tx) => {
        await tx.update(schema.users).set({ role: "admin" }).where(eq(schema.users.id, user.id));
        await tx.insert(schema.auditLogs).values({
          action: "user.role_changed",
          targetType: "user",
          targetId: user.id,
          metadata: { from: user.role, to: "admin", via: "cli" },
        });
      });
      console.log(`${email} is now an admin.`);
    }
  } finally {
    await client.end();
  }
}

main(email).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
