import { afterEach, describe, expect, it, vi } from "vitest";

const REQUIRED = {
  NODE_ENV: "development",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
  UPSTASH_REDIS_REST_TOKEN: "token",
  BETTER_AUTH_SECRET: "x".repeat(32),
  TICKET_SIGNING_SECRET: "y".repeat(32),
  PAYSTACK_SECRET_KEY: "sk_test_abc123",
};

async function load(vars: Record<string, string>) {
  vi.resetModules();
  vi.unstubAllEnvs();
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  const { env } = await import("./env");
  return env;
}

afterEach(() => vi.unstubAllEnvs());

describe("env", () => {
  it("treats blank optional keys as unset, as copied from .env.example", async () => {
    const env = await load({ ...REQUIRED, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", RESEND_API_KEY: "", EMAIL_FROM: "" });

    expect(env()).toMatchObject({
      GOOGLE_CLIENT_ID: undefined,
      RESEND_API_KEY: undefined,
      EMAIL_FROM: "CronTicket <onboarding@resend.dev>",
    });
  });

  it("names every missing variable", async () => {
    const env = await load({ NODE_ENV: "development" });

    expect(() => env()).toThrow(/DATABASE_URL[\s\S]*BETTER_AUTH_SECRET/);
  });

  it("refuses a live Paystack key outside production", async () => {
    const env = await load({ ...REQUIRED, PAYSTACK_SECRET_KEY: "sk_live_abc123" });

    expect(() => env()).toThrow(/PAYSTACK_SECRET_KEY: This is a live key/);
  });

  it("rejects half-configured Google sign-in", async () => {
    const env = await load({ ...REQUIRED, GOOGLE_CLIENT_ID: "id-only" });

    expect(() => env()).toThrow(/GOOGLE_CLIENT_SECRET/);
  });
});
