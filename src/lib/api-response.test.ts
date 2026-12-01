import { describe, expect, it, vi } from "vitest";

import { withErrorHandling } from "./api-response";
import { AppError } from "./errors";

const request = new Request("https://cronticket.test/api/thing");

describe("withErrorHandling", () => {
  it("returns an expected failure with its code, status and field errors", async () => {
    const handler = withErrorHandling(async () => {
      throw new AppError("VALIDATION_ERROR", "Some fields need attention.", {
        email: ["Enter a valid email address."],
      });
    });

    const response = await handler(request, {});
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Some fields need attention.",
      fields: { email: ["Enter a valid email address."] },
    });
    expect(body.error.requestId).toBe(response.headers.get("X-Request-Id"));
  });

  it("hides the detail of an unexpected error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = withErrorHandling(async () => {
      throw new Error("connection string postgres://user:secret@db");
    });

    const response = await handler(request, {});
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error.code).toBe("INTERNAL");
    expect(JSON.stringify(body)).not.toContain("secret");
  });

  it("sends error responses uncached", async () => {
    const handler = withErrorHandling(async () => {
      throw new AppError("NOT_FOUND", "Event not found.");
    });

    const response = await handler(request, {});

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
