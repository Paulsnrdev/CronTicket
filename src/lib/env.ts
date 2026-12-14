import "server-only";

import { z } from "zod";

// A blank line in .env (KEY=) means "not set", not an empty value.
const optional = <T extends z.ZodType>(type: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), type.optional());

// Only variables the code actually reads belong here. Add each new one in the same
// commit as the code that uses it, and keep .env.example in sync.
const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    NEXT_PUBLIC_APP_URL: z.url(),
    // Supabase transaction pooler (port 6543). Migrations use DIRECT_DATABASE_URL via drizzle.config.ts.
    DATABASE_URL: z.url(),
    UPSTASH_REDIS_REST_URL: z.url(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32, "Use at least 32 random characters"),
    // Signs ticket QR codes (lib/ticket-token.ts). Changing it voids every ticket already issued.
    TICKET_SIGNING_SECRET: z.string().min(32, "Use at least 32 random characters"),
    // Paystack → Settings → API Keys & Webhooks. Test keys (sk_test_) everywhere except production.
    PAYSTACK_SECRET_KEY: z.string().regex(/^sk_(test|live)_\w+$/, "Expected a Paystack secret key (sk_test_…)"),
    // Upstash console → QStash. Required in production; in development jobs are skipped without them.
    QSTASH_TOKEN: optional(z.string()),
    QSTASH_CURRENT_SIGNING_KEY: optional(z.string()),
    QSTASH_NEXT_SIGNING_KEY: optional(z.string()),
    // Vercel sends it to /api/cron/* as a bearer token. Without it those routes answer 404, so the
    // nightly view flush doesn't run (views stay in Redis for 8 days).
    CRON_SECRET: optional(z.string().min(16, "Use at least 16 random characters")),
    // Google sign-in is hidden until both are set.
    GOOGLE_CLIENT_ID: optional(z.string()),
    GOOGLE_CLIENT_SECRET: optional(z.string()),
    // Without a key, emails are not sent. In development they are written to the server log so links
    // can be clicked; in production only the subject is logged, because the links are credentials.
    // Optional in production only until a Resend account is set up: launch requires it (Phase 10).
    RESEND_API_KEY: optional(z.string().startsWith("re_")),
    // Optional. Google Maps Embed API key for the venue map; without it only a directions link shows.
    // Restrict it to your domains (HTTP referrers) in Google Cloud: it is visible in page HTML.
    GOOGLE_MAPS_EMBED_API_KEY: optional(z.string()),
    // Cloudinary → Settings → API Keys. Event banners and organizer logos; without all three, image
    // uploads are switched off and pages show their placeholders.
    CLOUDINARY_CLOUD_NAME: optional(z.string().regex(/^[\w-]+$/, "Expected a Cloudinary cloud name")),
    CLOUDINARY_API_KEY: optional(z.string().regex(/^\d+$/, "Expected a Cloudinary API key (digits)")),
    CLOUDINARY_API_SECRET: optional(z.string().min(10)),
    // The admin account /ocean/login signs in to with a password alone. Without it that page is a 404
    // and admins sign in at /login.
    ADMIN_EMAIL: optional(z.email().toLowerCase()),
    EMAIL_FROM: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(3).default("CronTicket <onboarding@resend.dev>"),
    ),
  })
  .superRefine((value, ctx) => {
    // A live key moves real money; a slip in development must not.
    if (value.NODE_ENV !== "production" && value.PAYSTACK_SECRET_KEY?.startsWith("sk_live_")) {
      ctx.addIssue({
        code: "custom",
        path: ["PAYSTACK_SECRET_KEY"],
        message: "This is a live key. Use a test key (sk_test_…) outside production",
      });
    }
    if (value.NODE_ENV === "production") {
      for (const key of ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY"] as const) {
        if (!value[key]) ctx.addIssue({ code: "custom", path: [key], message: "Required in production" });
      }
    }
    const cloudinary = [value.CLOUDINARY_CLOUD_NAME, value.CLOUDINARY_API_KEY, value.CLOUDINARY_API_SECRET].filter(Boolean).length;
    if (cloudinary !== 0 && cloudinary !== 3) {
      ctx.addIssue({ code: "custom", path: ["CLOUDINARY_API_SECRET"], message: "Set all three Cloudinary variables, or none" });
    }
    if (Boolean(value.GOOGLE_CLIENT_ID) !== Boolean(value.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["GOOGLE_CLIENT_SECRET"],
        message: "Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither",
      });
    }
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

// Parsed on first use rather than at import, so `next build` works without secrets.
// instrumentation.ts calls this at server start, so a bad deploy still fails before serving traffic.
export function env(): Env {
  if (cached) return cached;

  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);
  }
  cached = parsed.data;
  return cached;
}
