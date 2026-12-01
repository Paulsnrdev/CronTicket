import { describe, expect, it } from "vitest";

import { redact } from "./logger";

describe("redact", () => {
  it("hides credentials at any depth", () => {
    const result = redact({
      userId: "u_1",
      password: "hunter2",
      headers: { Authorization: "Bearer abc", "x-paystack-signature": "sig" },
      items: [{ apiKey: "sk_live_x", amount: 500 }],
    });

    expect(result).toEqual({
      userId: "u_1",
      password: "[redacted]",
      headers: { Authorization: "[redacted]", "x-paystack-signature": "[redacted]" },
      items: [{ apiKey: "[redacted]", amount: 500 }],
    });
  });

  it("keeps an error's message and stack", () => {
    const result = redact({ error: new Error("boom") }) as { error: { message: string; stack: string } };

    expect(result.error.message).toBe("boom");
    expect(result.error.stack).toContain("boom");
  });
});
